import { useEffect, useRef, useState } from 'react';
import { FileUp, Loader2, X } from 'lucide-react';
import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import {
  applyCopyTypeToSampleType,
  BRANDS,
  BRAND_ORDER,
  DEFAULT_SEASON_PRESETS,
  detectGllLfCopyType,
  extractFaCode,
  isGeneralNoAwbSample,
  isGllOrLfSampleType,
  isMsSampleType,
  normalizeSeasonLabel,
  type GllLfCopyType,
} from '../utils/samplingDomain';
import { extractDhlAwbFromPdfFile } from '../utils/dhlPdfReader';

export interface NewSamplePayload {
  brand: BrandId;
  category: CategoryId;
  pc5: string;
  pc9: string;
  gender: string;
  color: string;
  fabric: string;
  faCode: string;
  sampleType: string;
  season: string;
  size: string;
  qty: number;
  deadline: string;
  merchandiser: string;
  awbNumber: string;
}

interface AddSampleModalProps {
  isOpen: boolean;
  editingItem?: SampleItem | null;
  defaultBrand: BrandId;
  defaultCategory: CategoryId;
  defaultMerchandiser: string;
  onClose: () => void;
  onSubmit: (payload: NewSamplePayload, editingId?: string) => void;
}

const INPUT_CLS =
  'w-full rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-3 py-2.5 sm:py-2 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900';

export function AddSampleModal({
  isOpen,
  editingItem = null,
  defaultBrand,
  defaultCategory,
  defaultMerchandiser,
  onClose,
  onSubmit,
}: AddSampleModalProps) {
  const [brand, setBrand] = useState<BrandId>(defaultBrand);
  const [category, setCategory] = useState<CategoryId>(defaultCategory);
  const [pc5, setPc5] = useState('');
  const [pc9, setPc9] = useState('');
  const [gender, setGender] = useState('Men');
  const [color, setColor] = useState('');
  const [fabric, setFabric] = useState('');
  const [faCode, setFaCode] = useState('');
  const [sampleType, setSampleType] = useState('Development Sample');
  const [season, setSeason] = useState('');
  const [size, setSize] = useState('32X32');
  const [qty, setQty] = useState('4');
  const [deadline, setDeadline] = useState('');
  const [merchandiser, setMerchandiser] = useState(defaultMerchandiser);
  const [awbNumber, setAwbNumber] = useState('');
  const [pdfExtracting, setPdfExtracting] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [error, setError] = useState('');
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setBrand(editingItem.brand);
      setCategory(editingItem.category);
      setPc5(editingItem.pc5 || '');
      setPc9(editingItem.pc9 || '');
      setGender(editingItem.gender || 'Men');
      setColor(editingItem.color || '');
      setFabric(editingItem.fabric || '');
      setFaCode(editingItem.faCode || '');
      setSampleType(editingItem.sampleType || 'Development Sample');
      setSeason(editingItem.season || '');
      setSize(editingItem.size || '32X32');
      setQty(String(editingItem.qty || 1));
      setDeadline(editingItem.deadline || '');
      setMerchandiser(editingItem.merchandiser || defaultMerchandiser);
      setAwbNumber(editingItem.awbNumber || '');
      setPdfNotice(null);
      setError('');
    } else {
      setBrand(defaultBrand);
      setCategory(defaultCategory);
      setPc5('');
      setPc9('');
      setGender('Men');
      setColor('');
      setFabric('');
      setFaCode('');
      setSampleType(
        defaultBrand === 'levis' && defaultCategory === 'gll_lf_ms'
          ? 'GLL Sample — GD PD Copy'
          : defaultCategory === 'proto'
            ? 'Proto Sample'
            : 'Development Sample',
      );
      setSeason('');
      setSize('32X32');
      setQty('4');
      setDeadline('');
      setMerchandiser(defaultMerchandiser);
      setAwbNumber('');
      setPdfNotice(null);
      setError('');
    }
  }, [isOpen, editingItem, defaultBrand, defaultCategory, defaultMerchandiser]);

  const handleModalDhlPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPdfExtracting(true);
    setPdfNotice(null);
    try {
      const extracted = await extractDhlAwbFromPdfFile(file);
      setAwbNumber(extracted.awbNumber);
      setPdfNotice({
        type: 'success',
        text: `Extracted DHL AWB ${extracted.formattedAwb}${extracted.shipmentDate ? ` · Shipped ${extracted.shipmentDate}` : ''}`,
      });
    } catch (err) {
      setPdfNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to extract AWB from PDF.',
      });
    } finally {
      setPdfExtracting(false);
    }
  };

  if (!isOpen) return null;

  const isEditing = Boolean(editingItem);
  const categories = BRANDS[brand].categories;

  const handleBrandChange = (nextBrand: BrandId) => {
    setBrand(nextBrand);
    const validCategories = BRANDS[nextBrand].categories;
    const nextCategory = validCategories.some((c) => c.id === category)
      ? category
      : validCategories[0].id;
    setCategory(nextCategory);
    if (!isEditing && nextBrand === 'levis' && nextCategory === 'gll_lf_ms') {
      if (!isGllOrLfSampleType(sampleType) && !isMsSampleType(sampleType)) {
        setSampleType('GLL Sample — GD PD Copy');
      }
    }
  };

  const handleCategoryChange = (nextCategory: CategoryId) => {
    setCategory(nextCategory);
    if (!isEditing) {
      if (brand === 'levis' && nextCategory === 'gll_lf_ms') {
        if (!isGllOrLfSampleType(sampleType) && !isMsSampleType(sampleType)) {
          setSampleType('GLL Sample — GD PD Copy');
        }
      } else if (nextCategory === 'proto' && (sampleType === 'Development Sample' || sampleType.includes('GLL Sample'))) {
        setSampleType('Proto Sample');
      }
    }
  };

  const isLevisGllLfMs = brand === 'levis' && category === 'gll_lf_ms';
  const isMsSelected = isLevisGllLfMs && isMsSampleType(sampleType);
  const isGllOrLfSelected = isLevisGllLfMs && isGllOrLfSampleType(sampleType);
  const isGeneralNoAwb = isGeneralNoAwbSample(brand, category, sampleType);
  const hideAwbField = isGeneralNoAwb && !(isEditing && awbNumber.trim());
  const currentCopyType: GllLfCopyType = isMsSelected
    ? 'cluster_copy'
    : detectGllLfCopyType(sampleType);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pc5.trim() || !pc9.trim() || !color.trim()) {
      setError('PC5, PC9, and Color / Finish are required.');
      return;
    }
    const parsedQty = parseInt(qty, 10);
    if (Number.isNaN(parsedQty) || parsedQty < 1) {
      setError('Quantity must be at least 1.');
      return;
    }

    const cleanFabric = fabric.trim();
    const cleanFa = faCode.trim() || extractFaCode(cleanFabric);
    const rawType = sampleType.trim() || (isLevisGllLfMs ? 'GLL Sample — GD PD Copy' : 'Development Sample');
    const resolvedSampleType =
      isLevisGllLfMs && isMsSampleType(rawType)
        ? applyCopyTypeToSampleType(rawType, 'cluster_copy')
        : rawType;

    const resolvedAwb =
      isGeneralNoAwbSample(brand, category, resolvedSampleType) && !(isEditing && awbNumber.trim())
        ? ''
        : awbNumber.trim();

    onSubmit(
      {
        brand,
        category,
        pc5: pc5.trim(),
        pc9: pc9.trim(),
        gender: gender.trim() || 'Men',
        color: color.trim(),
        fabric: cleanFabric,
        faCode: cleanFa || 'N/A',
        sampleType: resolvedSampleType,
        season: normalizeSeasonLabel(season),
        size: size.trim() || '32X32',
        qty: parsedQty,
        deadline: deadline.trim() || 'TBD',
        merchandiser: merchandiser.trim() || defaultMerchandiser || 'Team',
        awbNumber: resolvedAwb,
      },
      editingItem?.id,
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-sample-title"
      data-testid={isEditing ? 'edit-sample-modal' : 'add-sample-modal'}
      className="fixed inset-0 z-50 bg-slate-950/50 dark:bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="liquid-modal rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[92vh] sm:max-h-[90vh] overflow-y-auto p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-900/8 dark:border-white/10">
          <div>
            <h2 id="add-sample-title" className="text-base font-bold text-slate-900 dark:text-slate-50">
              {isEditing ? `Edit Sample — ${editingItem?.pc9}` : 'Add New Sample'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {isEditing
                ? 'Adjust any sample details, section, FA code, or AWB. Existing completed stages are preserved.'
                : 'Create a single sample entry directly into any brand category.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sample dialog"
            className="liquid-btn p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3.5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="add-brand" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Brand
              </label>
              <select
                id="add-brand"
                value={brand}
                onChange={(e) => handleBrandChange(e.target.value as BrandId)}
                className={`${INPUT_CLS} font-medium`}
              >
                {BRAND_ORDER.map((brandId) => (
                  <option key={brandId} value={brandId}>
                    {BRANDS[brandId].name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="add-category" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Category
              </label>
              <select
                id="add-category"
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as CategoryId)}
                className={`${INPUT_CLS} font-medium`}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="add-pc5" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                PC5 *
              </label>
              <input
                id="add-pc5"
                type="text"
                required
                value={pc5}
                onChange={(e) => setPc5(e.target.value)}
                placeholder="e.g. 0084U"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              <label htmlFor="add-pc9" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                PC9 *
              </label>
              <input
                id="add-pc9"
                type="text"
                required
                value={pc9}
                onChange={(e) => setPc9(e.target.value)}
                placeholder="e.g. 0084U-0024"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="add-color" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Color / Finish *
              </label>
              <input
                id="add-color"
                type="text"
                required
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Dark Indigo Rinse"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label htmlFor="add-fa-code" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                FA Code
              </label>
              <input
                id="add-fa-code"
                type="text"
                value={faCode}
                onChange={(e) => setFaCode(e.target.value)}
                placeholder="Auto-extracted or e.g. FA408486"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="add-fabric" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Fabric / Mill Details
              </label>
              <input
                id="add-fabric"
                type="text"
                value={fabric}
                onChange={(e) => {
                  const next = e.target.value;
                  setFabric(next);
                  if (/FA[\s-]*\d+/i.test(next)) {
                    setFaCode(extractFaCode(next));
                  }
                }}
                placeholder="e.g. ARTISTIC MILLINERS — FA408486"
                className={INPUT_CLS}
              />
            </div>

            <div>
              {hideAwbField ? (
                <div
                  data-testid="add-sample-no-awb-note"
                  className="h-full rounded-xl border border-slate-900/10 dark:border-white/12 bg-slate-900/[0.025] dark:bg-white/[0.04] px-3 py-2 flex flex-col justify-center"
                >
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    AWB Stage Not Required
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    This General Sampling type finishes at Sending Date (no AWB stage).
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label htmlFor="add-awb" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      AWB Number (Optional)
                    </label>
                    <button
                      type="button"
                      disabled={pdfExtracting}
                      onClick={() => pdfInputRef.current?.click()}
                      data-testid="modal-upload-dhl-pdf-btn"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {pdfExtracting ? (
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <FileUp className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>{pdfExtracting ? 'Reading PDF...' : 'Upload DHL PDF'}</span>
                    </button>
                    <input
                      ref={pdfInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={handleModalDhlPdf}
                      data-testid="modal-dhl-pdf-input"
                      aria-label="Upload DHL AWB PDF"
                      className="hidden"
                    />
                  </div>
                  <input
                    id="add-awb"
                    type="text"
                    value={awbNumber}
                    onChange={(e) => setAwbNumber(e.target.value)}
                    placeholder="e.g. 6099403181 or upload DHL PDF"
                    className={`${INPUT_CLS} font-mono`}
                  />
                  {pdfNotice && (
                    <p
                      data-testid="modal-dhl-pdf-notice"
                      className={`mt-1 text-[11px] font-medium ${
                        pdfNotice.type === 'success'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {pdfNotice.text}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="add-sample-type" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Sample Type
              </label>
              <input
                id="add-sample-type"
                type="text"
                list={
                  isLevisGllLfMs
                    ? 'gll-lf-ms-sample-types'
                    : category === 'general'
                      ? 'general-sample-types'
                      : undefined
                }
                value={sampleType}
                onChange={(e) => setSampleType(e.target.value)}
                placeholder={isLevisGllLfMs ? 'GLL / LF / MS Sample' : 'Sealer / Dev / Test / Counter'}
                className={INPUT_CLS}
              />
              {isLevisGllLfMs && (
                <datalist id="gll-lf-ms-sample-types">
                  <option value="GLL Sample — GD PD Copy" />
                  <option value="GLL Sample — Cluster Copy" />
                  <option value="LF Sample — GD PD Copy" />
                  <option value="LF Sample — Cluster Copy" />
                  <option value="MS Sample — Cluster Copy" />
                </datalist>
              )}
              {category === 'general' && (
                <datalist id="general-sample-types">
                  <option value="Development Sample" />
                  <option value="Merchant Sample" />
                  <option value="Test Sample" />
                  <option value="Retest Sample" />
                  <option value="Sample Copy" />
                  <option value="Counter Sample" />
                  <option value="Sealer Sample" />
                  <option value="Fit Sample" />
                  <option value="FT/FDU Sample" />
                </datalist>
              )}
            </div>

            <div>
              <label htmlFor="add-season" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Season
              </label>
              <input
                id="add-season"
                type="text"
                list="season-preset-options"
                value={season}
                onChange={(e) => setSeason(e.target.value)}
                placeholder="H126 / H127"
                className={`${INPUT_CLS} font-mono`}
              />
              <datalist id="season-preset-options">
                {DEFAULT_SEASON_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="add-gender" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Gender
              </label>
              <input
                id="add-gender"
                type="text"
                list="gender-options"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                placeholder="Men / Women / Kids"
                className={INPUT_CLS}
              />
              <datalist id="gender-options">
                <option value="Men" />
                <option value="Women" />
                <option value="Kids" />
                <option value="Unisex" />
              </datalist>
            </div>

            <div>
              <label htmlFor="add-size" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Size
              </label>
              <input
                id="add-size"
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="32X32"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          {isLevisGllLfMs && (
            <div
              data-testid="add-sample-copy-type-section"
              className="rounded-xl border border-slate-900/10 dark:border-white/12 bg-slate-900/[0.025] dark:bg-white/[0.04] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Copy Type (GLL / LF / MS)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isMsSelected
                    ? 'MS Sampling uses Cluster Copy only (no Fit Review stage).'
                    : currentCopyType === 'gd_pd_copy'
                      ? 'GD PD Copy uses Fit Review (Approve/Reject) & rework loop.'
                      : currentCopyType === 'cluster_copy'
                        ? 'Cluster Copy has no Fit Review or rework stages.'
                        : 'Select GD PD Copy or Cluster Copy to track them separately.'}
                </div>
              </div>
              {isMsSelected ? (
                <span
                  data-testid="add-copy-type-ms-badge"
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-500/15 text-sky-800 dark:text-sky-200 border border-sky-500/25"
                >
                  Cluster Copy (MS only)
                </span>
              ) : isGllOrLfSelected ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="add-copy-type-gd-pd"
                    onClick={() =>
                      setSampleType(applyCopyTypeToSampleType(sampleType, 'gd_pd_copy'))
                    }
                    className={`liquid-btn px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                      currentCopyType === 'gd_pd_copy'
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white'
                        : 'border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-white'
                    }`}
                  >
                    GD PD Copy
                  </button>
                  <button
                    type="button"
                    data-testid="add-copy-type-cluster"
                    onClick={() =>
                      setSampleType(applyCopyTypeToSampleType(sampleType, 'cluster_copy'))
                    }
                    className={`liquid-btn px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                      currentCopyType === 'cluster_copy'
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white'
                        : 'border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-white'
                    }`}
                  >
                    Cluster Copy
                  </button>
                </div>
              ) : null}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="add-qty" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Quantity
              </label>
              <input
                id="add-qty"
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              <label htmlFor="add-deadline" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Deadline
              </label>
              <input
                id="add-deadline"
                type="text"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                placeholder="e.g. 22-Apr-26"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label htmlFor="add-merchandiser" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Merchandiser
              </label>
              <input
                id="add-merchandiser"
                type="text"
                value={merchandiser}
                onChange={(e) => setMerchandiser(e.target.value)}
                placeholder="Name"
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-900/8 dark:border-white/10 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm cursor-pointer"
            >
              {isEditing ? 'Save Changes' : 'Add Sample'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
