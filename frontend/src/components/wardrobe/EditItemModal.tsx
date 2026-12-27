import { useState, type FormEvent } from "react";
import { HiOutlineX } from "react-icons/hi";
import type { WardrobeCardItem } from "./WardrobeCard";
import { CATEGORIES, PATTERNS, SEASONS } from "./options";

export type ItemChanges = Pick<
  WardrobeCardItem,
  "category" | "item_type" | "color" | "pattern" | "season" | "material"
>;

interface EditItemModalProps {
  item: WardrobeCardItem;
  saving: boolean;
  onClose: () => void;
  onSave: (changes: ItemChanges) => void;
}

/** Saved values may differ in case from the option list, e.g. "summer". */
const matchOption = (options: string[], value?: string) =>
  options.find((o) => o.toLowerCase() === value?.toLowerCase()) ?? value ?? "";

export default function EditItemModal({
  item,
  saving,
  onClose,
  onSave,
}: EditItemModalProps) {
  const [form, setForm] = useState<ItemChanges>({
    category: item.category ?? "",
    item_type: item.item_type,
    color: item.color,
    pattern: matchOption(PATTERNS, item.pattern),
    season: matchOption(SEASONS, item.season),
    material: item.material ?? "",
  });

  const update = (key: keyof ItemChanges) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave(form);
  };

  const select = (label: string, key: keyof ItemChanges, options: string[]) => (
    <label className="wr-field">
      <span>{label}</span>
      <select value={form[key] ?? ""} onChange={(e) => update(key)(e.target.value)}>
        <option value="">Not set</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );

  const text = (label: string, key: keyof ItemChanges, required = false) => (
    <label className="wr-field">
      <span>{label}</span>
      <input
        value={form[key] ?? ""}
        required={required}
        maxLength={80}
        onChange={(e) => update(key)(e.target.value)}
      />
    </label>
  );

  return (
    <div className="wr-modal-overlay" onClick={onClose}>
      <form
        className="wr-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${item.item_type}`}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="wr-modal-header">
          <h3>Edit item</h3>
          <button type="button" onClick={onClose} aria-label="Close">
            <HiOutlineX size={20} />
          </button>
        </div>
        {select("Category", "category", CATEGORIES)}
        {text("Item type", "item_type", true)}
        {text("Colour", "color", true)}
        {select("Pattern", "pattern", PATTERNS)}
        {select("Season", "season", SEASONS)}
        {text("Material", "material")}
        <button type="submit" className="wr-add-btn" disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </form>
    </div>
  );
}
