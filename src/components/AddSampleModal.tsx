import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { BrandId, CategoryId } from '../types/sampling';
import { BRANDS, BRAND_ORDER } from '../utils/samplingDomain';

export interface NewSamplePayload {
  brand: BrandId;
  category: CategoryId;
  pc5: string;
  pc9: string;
  gender: string;
  color: string;
  fabric: string;
  sampleType: string;
  size: string;
  qty: number;
  deadline: string;
  merchandiser: string;
}

interface AddSampleModalProps {
  isOpen: boolean;
  defaultBrand: BrandId;
  defaultCategory: CategoryId;
  defaultMerchandiser: string;
  onClose: () => void;
  onSubmit: (payload: NewSamplePayload) => void;
}

const INPUT_CLS =
  'w-full rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900';

export function AddSampleModal({
  isOpen,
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
  const [sampleType, setSampleType] = useState('Development Sample');
  const [size, setSize] = useState('32X32');
  const [qty, setQty] = useState('4');
  const [deadline, setDeadline] = useState('');
  const [merchandiser, setMerchandiser] = useState(defaultMerchandiser);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setBrand(defaultBrand);
      setCategory(defaultCategory);
      setPc5('');
      setPc9('');
      setGender('Men');
      setColor('');
      setFabric('');
      setSampleType('Development Sample');
      setSize('32X32');
      setQty('4');
      setDeadline('');
      setMerchandiser(defaultMerchandiser);
      setError('');
    }
  }, [isOpen, defaultBrand, defaultCategory, defaultMerchandiser]);

  if (!isOpen) return null;

  const categories = BRANDS[brand].categories;

  const handleBrandChange = (nextBrand: BrandId) => {
    setBrand(nextBrand);
    const validCategories = BRANDS[nextBrand].categories;
    if (!validCategories.some((c) => c.id === category)) {
      setCategory(validCategories[0].id);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pc5.trim() || !pc9.trim() || !color.trim() || !fabric.trim()) {
      setError('PC5, PC9, Color, and FA / Fabric Code are required.');
      return;
    }
    const parsedQty = parseInt(qty, 10);
    if (Number.isNaN(parsedQty) || parsedQty < 1) {
      setError('Quantity must be at least 1.');
      return;
    }

    onSubmit({
      brand,
      category,
      pc5: pc5.trim(),
      pc9: pc9.trim(),
      gender,
      color: color.trim(),
      fabric: fabric.trim(),
      sampleType: sampleType.trim() || 'Development Sample',
      size: size.trim() || '32X32',
      qty: parsedQty,
      deadline: deadline.trim() || 'TBD',
      merchandiser: merchandiser.trim() || defaultMerchandiser || 'Team',
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-sample-title"
      className="fixed inset-0 z-50 bg-slate-950/35 dark:bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="liquid-modal rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-900/8 dark:border-white/10">
          <div>
            <h2 id="add-sample-title" className="text-base font-bold text-slate-900 dark:text-slate-50">
              Add New Sample
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Create a single sample entry directly into any brand category.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add sample dialog"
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
                onChange={(e) => setCategory(e.target.value as CategoryId)}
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
              <label htmlFor="add-fabric" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                FA / Fabric Code *
              </label>
              <input
                id="add-fabric"
                type="text"
                required
                value={fabric}
                onChange={(e) => setFabric(e.target.value)}
                placeholder="e.g. ARTISTIC FA408486"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="add-sample-type" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Sample Type
              </label>
              <input
                id="add-sample-type"
                type="text"
                value={sampleType}
                onChange={(e) => setSampleType(e.target.value)}
                placeholder="Sealer / GLL / Proto"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label htmlFor="add-gender" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Gender
              </label>
              <select
                id="add-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="Men">Men</option>
                <option value="Women">Women</option>
                <option value="Kids">Kids</option>
                <option value="Unisex">Unisex</option>
              </select>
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
              Add Sample
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
