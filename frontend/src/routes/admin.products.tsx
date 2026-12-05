import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { formatINR } from "@/lib/format";
import { MSButton } from "@/components/ms/Button";
import { useAuth } from "@/store/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/products")({ component: AdminProducts });

type VariantSizeRow = {
  id?: string;
  size: string;
  stock: number;
  sku: string;
  barcode: string;
  price_override: string;
  sale_price_override: string;
  is_active: boolean;
};

type ColorVariantGroup = {
  name: string;
  hex: string;
  images: string[];
  newImageFiles: File[];
  sizes: VariantSizeRow[];
};

const createDefaultColorGroup = (name = "Black", hex = "#000000"): ColorVariantGroup => ({
  name,
  hex,
  images: [],
  newImageFiles: [],
  sizes: [
    { size: "S", stock: 0, sku: "", barcode: "", price_override: "", sale_price_override: "", is_active: true },
    { size: "M", stock: 0, sku: "", barcode: "", price_override: "", sale_price_override: "", is_active: true },
    { size: "L", stock: 0, sku: "", barcode: "", price_override: "", sale_price_override: "", is_active: true },
    { size: "XL", stock: 0, sku: "", barcode: "", price_override: "", sale_price_override: "", is_active: true },
  ],
});

function AdminProducts() {
  const token = useAuth((s) => s.token);
  const [productsList, setProductsList] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [productToDelete, setProductToDelete] = useState<any | null>(null);
  const [stockEditProduct, setStockEditProduct] = useState<any | null>(null);
  const [editSizeStock, setEditSizeStock] = useState<Record<string, number>>({});
  const [stockNote, setStockNote] = useState("");

  // Admin pagination & filtering
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({
    all: 0,
    published: 0,
    draft: 0,
    inactive: 0,
    archived: 0,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Form states
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [highPrice, setHighPrice] = useState("");
  const [lowPrice, setLowPrice] = useState("");
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [productStatus, setProductStatus] = useState<"published" | "draft" | "inactive" | "archived">("published");
  const [isNewManual, setIsNewManual] = useState<string>("auto");
  const [activeFilterTab, setActiveFilterTab] = useState<"all" | "published" | "draft" | "inactive" | "archived">("all");
  const [brand, setBrand] = useState("MANSEEK");
  const [material, setMaterial] = useState("");
  const [sku, setSku] = useState("");
  const [colorVariants, setColorVariants] = useState<ColorVariantGroup[]>([createDefaultColorGroup()]);
  const [newVariantSizeInputs, setNewVariantSizeInputs] = useState<Record<number, string>>({});

  // Per-size stock: { S: 10, M: 5, L: 0, XL: 3 }
  const PRESET_SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
  const [sizeStock, setSizeStock] = useState<Record<string, number>>({ S: 0, M: 0, L: 0, XL: 0 });
  const [newSizeLabel, setNewSizeLabel] = useState("");

  // Tags feature state and handlers
  const PRESET_TAGS = ["New Drop", "Trending", "Best Seller", "Limited Edition", "Oversized", "Heavyweight"];
  const [tags, setTags] = useState<string[]>([]);
  const [newTagLabel, setNewTagLabel] = useState("");

  const toggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addCustomTag = (tag: string) => {
    const clean = tag.trim();
    if (!clean) return;
    if (!tags.includes(clean)) {
      setTags((prev) => [...prev, clean]);
    }
    setNewTagLabel("");
  };

  // Edit tags state and handlers
  const [tagsEditProduct, setTagsEditProduct] = useState<any | null>(null);
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editNewTagLabel, setEditNewTagLabel] = useState("");

  const openTagsEdit = (product: any) => {
    setEditTags(product.tags || []);
    setEditNewTagLabel("");
    setTagsEditProduct(product);
  };

  const toggleEditTag = (tag: string) => {
    setEditTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addEditCustomTag = (tag: string) => {
    const clean = tag.trim();
    if (!clean) return;
    if (!editTags.includes(clean)) {
      setEditTags((prev) => [...prev, clean]);
    }
    setEditNewTagLabel("");
  };

  const handleSaveTags = async () => {
    if (!tagsEditProduct) return;
    try {
      toast.loading("Updating tags...", { id: "edit-tags" });
      const res = await fetch(`${import.meta.env.VITE_API_URL}/admin/products/${tagsEditProduct.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ tags: editTags }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update tags");
      toast.success(`Tags updated for ${tagsEditProduct.name}!`, { id: "edit-tags" });
      setTagsEditProduct(null);
      loadData();
    } catch (err: any) {
      toast.error(err.message, { id: "edit-tags" });
    }
  };

  const setSizeQty = (size: string, qty: number) => {
    setSizeStock((prev) => ({ ...prev, [size]: Math.max(0, qty) }));
  };

  const addSize = (size: string) => {
    const label = size.trim().toUpperCase();
    if (!label) return;
    setSizeStock((prev) => ({ ...prev, [label]: prev[label] ?? 0 }));
    setNewSizeLabel("");
  };

  const removeSize = (size: string) => {
    setSizeStock((prev) => {
      const copy = { ...prev };
      delete copy[size];
      return copy;
    });
  };

  const totalSizeStock = Object.values(sizeStock).reduce((a, b) => a + b, 0);

  // Custom Color states
  const [colorName, setColorName] = useState("Black");
  const [colorHex, setColorHex] = useState("#000000");

  const slugify = (text: string) => {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
  };

  const handleNameChange = (val: string) => {
    setName(val);
    setSlug(slugify(val));
  };

  async function loadData(targetPage = page) {
    if (!token) return;
    try {
      setLoading(true);
      const q = new URLSearchParams({
        page: String(targetPage),
        limit: "25",
        status: activeFilterTab,
        category: categoryFilter,
        search: searchQuery.trim(),
      });
      const [prodRes, catRes] = await Promise.all([
        fetch(`${import.meta.env.VITE_API_URL}/admin/products?${q.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${import.meta.env.VITE_API_URL}/admin/categories`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (prodRes.ok) {
        const prodData = await prodRes.json();
        setProductsList(prodData.products || []);
        setTotalProducts(prodData.total ?? (prodData.products?.length || 0));
        setTotalPages(prodData.totalPages || 1);
        if (prodData.counts) setStatusCounts(prodData.counts);
      }
      if (catRes.ok) {
        const catData = await catRes.json();
        setCategories(catData);
        if (!editingProduct && catData.length > 0 && !categoryId) {
          setCategoryId(catData[0].id);
        }
      }
    } catch (err) {
      console.error("Error loading products:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) loadData(page);
  }, [token, page, activeFilterTab, categoryFilter]);

  const toggleSize = async (product: any, size: string) => {
    const currentSizes = product.sizes || [];
    let newSizes: string[];
    
    if (currentSizes.includes(size)) {
      newSizes = currentSizes.filter((s: string) => s !== size);
    } else {
      newSizes = [...currentSizes, size];
    }

    try {
      toast.loading(`Updating ${product.name} sizes...`, { id: "update-sizes" });
      const res = await fetch(`${import.meta.env.VITE_API_URL}/admin/products/${product.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ sizes: JSON.stringify(newSizes) }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update sizes");
      }

      toast.success(`${product.name} sizes updated successfully!`, { id: "update-sizes" });
      loadData();
    } catch (err: any) {
      toast.error(err.message, { id: "update-sizes" });
    }
  };

  const openStockEdit = (product: any) => {
    const current: Record<string, number> =
      product.size_stock && Object.keys(product.size_stock).length > 0
        ? { ...product.size_stock }
        : Object.fromEntries((product.sizes || []).map((s: string) => [s, product.stock || 0]));
    setEditSizeStock(current);
    setStockNote("");
    setStockEditProduct(product);
  };

  const handleSaveStock = async () => {
    if (!stockEditProduct) return;
    try {
      toast.loading("Updating stock...", { id: "edit-stock" });
      const res = await fetch(`${import.meta.env.VITE_API_URL}/admin/products/${stockEditProduct.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ size_stock: editSizeStock }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update stock");
      toast.success(`Stock updated for ${stockEditProduct.name}!`, { id: "edit-stock" });
      setStockEditProduct(null);
      loadData();
    } catch (err: any) {
      toast.error(err.message, { id: "edit-stock" });
    }
  };

  const handleCategoryChange = async (product: any, newCatId: string) => {
    if (!newCatId || newCatId === product.category_id) return;
    try {
      toast.loading(`Updating category for ${product.name}...`, { id: "update-cat" });
      const res = await fetch(`${import.meta.env.VITE_API_URL}/admin/products/${product.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ category_id: newCatId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update category");

      const targetCat = categories.find((c) => c.id === newCatId);
      toast.success(`${product.name} category updated to ${targetCat?.name || "new category"}!`, { id: "update-cat" });
      loadData();
    } catch (err: any) {
      toast.error(err.message, { id: "update-cat" });
    }
  };

  const handleImageFilesChange = (incoming: FileList | null) => {
    if (!incoming) return;
    const arr = Array.from(incoming);
    setImageFiles((prev) => {
      const combined = [...prev, ...arr];
      return combined.slice(0, 5); // max 5 images
    });
  };

  const removeImageFile = (index: number) => {
    setImageFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExportCSV = async () => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL}/admin/products/export`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to export CSV");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "manseek-products.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err.message || "Export failed");
    }
  };

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      toast.loading("Importing products from CSV...", { id: "csv-imp" });
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`${import.meta.env.VITE_API_URL}/admin/products/import`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");

      toast.success(data.message || "CSV imported successfully!", { id: "csv-imp" });
      loadData();
    } catch (err: any) {
      toast.error(err.message, { id: "csv-imp" });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDuplicate = async (p: any) => {
    try {
      toast.loading(`Duplicating ${p.name}...`, { id: "dup" });
      const res = await fetch(`${import.meta.env.VITE_API_URL}/admin/products/${p.id}/duplicate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed");
      toast.success("Product duplicated as draft!", { id: "dup" });
      loadData();
    } catch (err: any) {
      toast.error(err.message, { id: "dup" });
    }
  };

  const resetProductForm = () => {
    setEditingProduct(null);
    setName("");
    setSlug("");
    setDescription("");
    setCategoryId(categories[0]?.id || "");
    setHighPrice("");
    setLowPrice("");
    setSizeStock({ S: 0, M: 0, L: 0, XL: 0 });
    setTags([]);
    setColorName("Black");
    setColorHex("#000000");
    setColorVariants([createDefaultColorGroup()]);
    setExistingImages([]);
    setImageFiles([]);
    setProductStatus("published");
    setIsNewManual("auto");
    setMaterial("");
    setSku("");
  };

  const openCreateModal = () => {
    resetProductForm();
    setShowModal(true);
  };

  const openEditModal = (p: any) => {
    setEditingProduct(p);
    setName(p.name || "");
    setSlug(p.slug || "");
    setDescription(p.description || "");
    setCategoryId(p.category_id || "");
    setHighPrice(p.base_price !== undefined && p.base_price !== null ? String(p.base_price) : "");
    setLowPrice(p.sale_price !== undefined && p.sale_price !== null ? String(p.sale_price) : "");
    setTags(Array.isArray(p.tags) ? p.tags : []);
    setExistingImages(Array.isArray(p.images) ? p.images : []);
    setImageFiles([]);
    setProductStatus((p.status || "published") as any);
    setIsNewManual(p.is_new_manual === true ? "always" : p.is_new_manual === false ? "never" : "auto");
    setBrand(p.brand || "MANSEEK");
    setMaterial(p.material || "");
    setSku(p.sku || "");

    const existingVariants: any[] = Array.isArray(p.product_variants) ? p.product_variants : [];
    const prodColors: any[] = Array.isArray(p.colors) && p.colors.length > 0
      ? p.colors
      : [{ name: "Black", hex: "#000000", images: [] }];

    const groups: ColorVariantGroup[] = prodColors.map((c) => {
      const matchingVars = existingVariants.filter(
        (v) => (v.color || "").toLowerCase() === (c.name || "").toLowerCase()
      );
      const sizeRows: VariantSizeRow[] = matchingVars.length > 0
        ? matchingVars.map((v) => ({
            id: v.id,
            size: v.size || "ONESIZE",
            stock: Number(v.stock || 0),
            sku: v.sku || "",
            barcode: v.barcode || "",
            price_override: v.price_override !== null && v.price_override !== undefined ? String(v.price_override) : "",
            sale_price_override: v.sale_price_override !== null && v.sale_price_override !== undefined ? String(v.sale_price_override) : "",
            is_active: v.is_active !== false,
          }))
        : Object.entries(p.size_stock || { S: 0, M: 0, L: 0, XL: 0 }).map(([sz, qty]) => ({
            size: sz,
            stock: Number(qty) || 0,
            sku: "",
            barcode: "",
            price_override: "",
            sale_price_override: "",
            is_active: true,
          }));
      return {
        name: c.name || "Standard",
        hex: c.hex || "#000000",
        images: Array.isArray(c.images) ? c.images : [],
        newImageFiles: [],
        sizes: sizeRows,
      };
    });

    // Include any variant colour not listed in p.colors
    existingVariants.forEach((v) => {
      const cName = v.color || "";
      if (cName && !groups.some((g) => g.name.toLowerCase() === cName.toLowerCase())) {
        groups.push({
          name: cName,
          hex: v.option_matrix?.color_hex || "#333333",
          images: v.option_matrix?.images || [],
          newImageFiles: [],
          sizes: [{
            id: v.id,
            size: v.size || "ONESIZE",
            stock: Number(v.stock || 0),
            sku: v.sku || "",
            barcode: v.barcode || "",
            price_override: v.price_override !== null && v.price_override !== undefined ? String(v.price_override) : "",
            sale_price_override: v.sale_price_override !== null && v.sale_price_override !== undefined ? String(v.sale_price_override) : "",
            is_active: v.is_active !== false,
          }],
        });
      }
    });

    setColorVariants(groups.length > 0 ? groups : [createDefaultColorGroup()]);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Please enter a product name");
      return;
    }

    // Only enforce required category/price when immediately publishing
    if (productStatus === "published") {
      if (!categoryId) {
        toast.error("Please select a category to publish");
        return;
      }
      if (!highPrice || Number(highPrice) <= 0) {
        toast.error("Please specify a valid base price to publish");
        return;
      }
    }

    const validColors = colorVariants.filter((c) => c.name.trim());
    if (validColors.length === 0) {
      toast.error("Please add at least one colour");
      return;
    }

    try {
      const isEdit = Boolean(editingProduct);
      toast.loading(
        isEdit
          ? `Updating ${name}...`
          : productStatus === "draft"
          ? "Saving product draft..."
          : `Publishing product...`,
        { id: "add-product" }
      );
      
      const formData = new FormData();
      formData.append("name", name);
      formData.append("slug", slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
      formData.append("description", description);
      if (categoryId) formData.append("category_id", categoryId);
      formData.append("base_price", highPrice || "0");
      formData.append("sale_price", lowPrice || "");
      formData.append("status", productStatus);
      formData.append("brand", brand);
      formData.append("material", material);
      if (sku) formData.append("sku", sku);

      // Automatic NEW badge override
      if (isNewManual === "always") formData.append("is_new_manual", "true");
      else if (isNewManual === "never") formData.append("is_new_manual", "false");
      else formData.append("is_new_manual", "");
      
      const colorsPayload = validColors.map((c) => ({
        name: c.name.trim(),
        hex: c.hex || "#000000",
        images: c.images || [],
      }));

      const variantsPayload: any[] = [];
      validColors.forEach((c) => {
        c.sizes.forEach((s) => {
          if (!s.size.trim()) return;
          variantsPayload.push({
            ...(s.id ? { id: s.id } : {}),
            color: c.name.trim(),
            color_hex: c.hex || "#000000",
            size: s.size.trim().toUpperCase(),
            stock: Math.max(0, Number(s.stock) || 0),
            sku: s.sku.trim() || undefined,
            barcode: s.barcode.trim() || null,
            price_override: s.price_override !== "" ? Number(s.price_override) : null,
            sale_price_override: s.sale_price_override !== "" ? Number(s.sale_price_override) : null,
            is_active: s.is_active !== false,
          });
        });
      });

      formData.append("colors", JSON.stringify(colorsPayload));
      formData.append("variants", JSON.stringify(variantsPayload));
      formData.append("tags", JSON.stringify(tags));
      formData.append("images", JSON.stringify(existingImages));

      for (const file of imageFiles) {
        formData.append("images", file);
      }
      validColors.forEach((c, idx) => {
        c.newImageFiles.forEach((file) => {
          formData.append(`color_images_${idx}`, file);
        });
      });

      const url = isEdit
        ? `${import.meta.env.VITE_API_URL}/admin/products/${editingProduct.id}`
        : `${import.meta.env.VITE_API_URL}/admin/products`;

      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to ${isEdit ? "update" : "create"} product`);

      toast.success(
        isEdit
          ? `${name} updated successfully!`
          : productStatus === "draft"
          ? "Draft product saved successfully!"
          : `Product published successfully with automatic NEW badge!`,
        { id: "add-product" }
      );
      setShowModal(false);
      resetProductForm();
      loadData(isEdit ? page : 1);
      if (!isEdit) setPage(1);
    } catch (err: any) {
      toast.error(err.message, { id: "add-product" });
    }
  };

  const handleDeleteProduct = async () => {
    if (!productToDelete) return;
    try {
      toast.loading(`Deleting ${productToDelete.name}...`, { id: "delete-product" });
      const res = await fetch(`${import.meta.env.VITE_API_URL}/admin/products/${productToDelete.id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete product");
      }

      toast.success(`${productToDelete.name} deleted successfully!`, { id: "delete-product" });
      setProductToDelete(null);
      loadData();
    } catch (err: any) {
      toast.error(err.message, { id: "delete-product" });
    }
  };

  if (loading) {
    return <div className="text-mid-gray animate-pulse font-display">Loading products...</div>;
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl tracking-tight text-white">PRODUCTS</h1>
          <p className="text-xs text-light-gray mt-1">Manage catalog listings, variants, draft products, and inventory.</p>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleImportCSV}
            accept=".csv"
            className="hidden"
          />
          <MSButton size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
            Import CSV
          </MSButton>
          <MSButton size="sm" variant="outline" onClick={handleExportCSV}>
            Export CSV
          </MSButton>
          <MSButton size="sm" onClick={openCreateModal}>
            + Add Product
          </MSButton>
        </div>
      </div>

      <div className="mt-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-dark-gray/40 pb-3">
        <div className="flex flex-wrap gap-2">
          {(["all", "published", "draft", "inactive", "archived"] as const).map((t) => {
            const count = statusCounts[t] ?? 0;
            return (
              <button
                key={t}
                onClick={() => {
                  setActiveFilterTab(t);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-sm text-xs font-display tracking-widest uppercase transition-all ${
                  activeFilterTab === t ? "bg-lime text-black font-bold" : "bg-off-black text-light-gray hover:text-white"
                }`}
              >
                {t} ({count})
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setPage(1);
                loadData(1);
              }
            }}
            placeholder="Search name or SKU..."
            className="h-9 px-3 bg-charcoal border border-dark-gray rounded-sm text-xs text-white focus:border-lime focus:outline-none w-48"
          />
          <MSButton
            size="sm"
            variant="outline"
            onClick={() => {
              setPage(1);
              loadData(1);
            }}
          >
            Search
          </MSButton>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-2 bg-charcoal border border-dark-gray rounded-sm text-xs text-white focus:border-lime focus:outline-none capitalize"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-8 bg-off-black border border-dark-gray rounded-md overflow-hidden">
        {productsList.length === 0 ? (
          <p className="text-sm text-mid-gray p-8 text-center">No products found.</p>
        ) : (
          <table className="w-full text-sm text-white">
            <thead className="text-light-gray text-left text-xs uppercase tracking-widest bg-charcoal">
              <tr>
                <th className="p-4">Product</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Sizes Stock</th>
                <th>Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {productsList.map((p) => {
                // Find category label
                const cat = categories.find((c) => c.id === p.category_id);
                const prodStatus = p.status || "published";
                const colorCount = Array.isArray(p.colors) ? p.colors.length : 0;
                return (
                  <tr key={p.id} className="border-t border-dark-gray hover:bg-charcoal/20 transition-all">
                    <td className="p-4 flex items-center gap-3">
                      <img
                        src={p.images?.[0] || "/images/prod-1.jpg"}
                        alt=""
                        className="h-12 w-10 object-cover rounded-sm"
                      />
                      <div>
                        <span className="block">{p.name}</span>
                        {colorCount > 0 && (
                          <span className="text-[10px] text-light-gray">
                            {colorCount} {colorCount === 1 ? "colour" : "colours"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="capitalize">
                      <select
                        value={p.category_id || ""}
                        onChange={(e) => handleCategoryChange(p, e.target.value)}
                        className="bg-charcoal border border-dark-gray rounded-sm text-xs text-white px-2 py-1 focus:border-lime focus:outline-none capitalize cursor-pointer hover:border-lime transition-all"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div className="flex flex-col">
                        <span className="text-lime font-bold">{formatINR(parseFloat(p.sale_price || p.base_price))}</span>
                        {p.sale_price && (
                          <span className="text-xs text-mid-gray line-through">{formatINR(parseFloat(p.base_price))}</span>
                        )}
                      </div>
                    </td>
                    <td>{p.stock}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(p.size_stock || {}).length > 0
                          ? Object.entries(p.size_stock as Record<string,number>).map(([size, qty]) => (
                            <button
                              key={size}
                              onClick={() => toggleSize(p, size)}
                              title={`${size}: ${qty} units — click to toggle`}
                              className={`flex flex-col items-center px-1.5 py-0.5 rounded-sm border text-[9px] font-bold transition-all ${
                                Number(qty) > 0
                                  ? "bg-lime/20 border-lime text-lime hover:bg-lime/30"
                                  : "bg-charcoal/50 border-dark-gray text-mid-gray opacity-40 hover:opacity-80"
                              }`}
                            >
                              <span>{size}</span>
                              <span className="font-mono">{qty}</span>
                            </button>
                          ))
                          : (p.sizes || []).map((size: string) => (
                            <button
                              key={size}
                              onClick={() => toggleSize(p, size)}
                              className="h-6 w-6 text-[10px] font-bold rounded-sm border bg-lime/20 border-lime text-lime hover:bg-lime/30 transition-all"
                            >
                              {size}
                            </button>
                          ))
                        }
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-col gap-1 items-start">
                        <span
                          className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-sm font-bold ${
                            prodStatus === "published"
                              ? "bg-lime/20 text-lime"
                              : prodStatus === "draft"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-dark-gray text-light-gray"
                          }`}
                        >
                          {prodStatus}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-sm ${
                            p.stock > 0
                              ? "bg-success/20 text-success"
                              : "bg-danger/20 text-danger"
                          }`}
                        >
                          {p.stock > 0 ? "In Stock" : "Sold Out"}
                        </span>
                      </div>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-3">
                        <button
                          onClick={() => openEditModal(p)}
                          className="text-xs uppercase tracking-widest text-lime hover:underline font-bold font-display"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => openStockEdit(p)}
                          className="text-xs uppercase tracking-widest text-lime hover:underline font-bold font-display"
                        >
                          Edit Stock
                        </button>
                        <button
                          onClick={() => openTagsEdit(p)}
                          className="text-xs uppercase tracking-widest text-lime hover:underline font-bold font-display"
                        >
                          Edit Tags
                        </button>
                        <button
                          onClick={() => handleDuplicate(p)}
                          className="text-xs uppercase tracking-widest text-light-gray hover:text-white hover:underline font-bold font-display"
                        >
                          Duplicate
                        </button>
                        <button
                          onClick={() => setProductToDelete(p)}
                          className="text-xs uppercase tracking-widest text-danger hover:underline hover:text-red-400 font-bold font-display"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Controls */}
      <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-light-gray">
        <p>
          Showing {productsList.length} of {totalProducts} products (Page {page} of {totalPages})
        </p>
        <div className="flex items-center gap-2">
          <MSButton
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </MSButton>
          <MSButton
            size="sm"
            variant="outline"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </MSButton>
        </div>
      </div>

      {/* GORGEOUS MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 backdrop-blur-sm p-4 py-8">
          <div className="w-full max-w-2xl bg-off-black border border-dark-gray rounded-md p-8 space-y-6 relative">
            <button
              onClick={() => setShowModal(false)}
              className="absolute top-4 right-4 text-light-gray hover:text-white font-bold"
            >
              ✕
            </button>
            <div>
              <p className="font-display tracking-[0.3em] text-xs text-lime">MANSEEK</p>
              <h2 className="font-display text-2xl tracking-tight mt-1 text-white">
                {editingProduct ? "EDIT PRODUCT" : "ADD NEW PRODUCT"}
              </h2>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4 bg-charcoal/40 p-3 rounded border border-dark-gray/50">
                <div>
                  <label className="text-[10px] text-lime uppercase tracking-widest block mb-1 font-bold">
                    Lifecycle Status *
                  </label>
                  <select
                    value={productStatus}
                    onChange={(e) => setProductStatus(e.target.value as any)}
                    className="w-full h-9 px-2 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-xs"
                  >
                    <option value="published">Published (Live on Store)</option>
                    <option value="draft">Draft (Save Incomplete)</option>
                    <option value="inactive">Inactive (Hidden)</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-lime uppercase tracking-widest block mb-1 font-bold">
                    "NEW" Badge Automation
                  </label>
                  <select
                    value={isNewManual}
                    onChange={(e) => setIsNewManual(e.target.value)}
                    className="w-full h-9 px-2 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-xs"
                  >
                    <option value="auto">Automatic (30 Days)</option>
                    <option value="always">Always Display NEW</option>
                    <option value="never">Suppress NEW Badge</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-light-gray uppercase tracking-widest block mb-1">
                    Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="Void Oversized Tee"
                    className="w-full h-10 px-3 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-light-gray uppercase tracking-widest block mb-1">
                    Slug
                  </label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="void-oversized-tee"
                    className="w-full h-10 px-3 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-light-gray uppercase tracking-widest block mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Heavyweight 280 GSM cotton..."
                  className="w-full p-3 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-sm resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-light-gray uppercase tracking-widest block mb-1">
                    Base Price (MRP ₹) {productStatus === "published" && "*"}
                  </label>
                  <input
                    type="number"
                    value={highPrice}
                    onChange={(e) => setHighPrice(e.target.value)}
                    placeholder="2000"
                    className="w-full h-10 px-3 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-light-gray uppercase tracking-widest block mb-1">
                    Sale Price (₹)
                  </label>
                  <input
                    type="number"
                    value={lowPrice}
                    onChange={(e) => setLowPrice(e.target.value)}
                    placeholder="800"
                    className="w-full h-10 px-3 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-sm"
                  />
                </div>
              </div>

              {highPrice && lowPrice && (
                <div className="text-xs text-lime font-bold tracking-wider bg-lime/10 px-3 py-1.5 rounded-sm border border-lime/30 w-fit">
                  Calculated Discount: {Math.round((1 - parseFloat(lowPrice) / parseFloat(highPrice)) * 100)}% OFF
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-light-gray uppercase tracking-widest block mb-1">
                    Category
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full h-10 px-2 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-sm capitalize"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* ── Per-size stock builder ── */}
              {/* Multi-Colour Variants & Inventory */}
              <div className="space-y-3 border border-dark-gray rounded-md p-4 bg-charcoal/20">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs text-lime uppercase tracking-widest font-bold block">
                      Colours &amp; Variant Inventory
                    </label>
                    <p className="text-[10px] text-mid-gray">
                      Add multiple colours, per-colour images, sizes, stock, SKUs &amp; price overrides under this product.
                    </p>
                  </div>
                  <MSButton
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setColorVariants((prev) => [
                        ...prev,
                        createDefaultColorGroup(`Colour ${prev.length + 1}`, "#333333"),
                      ])
                    }
                  >
                    + Add Colour
                  </MSButton>
                </div>

                {colorVariants.map((cg, cIdx) => {
                  const colorTotalStock = cg.sizes
                    .filter((s) => s.is_active)
                    .reduce((sum, s) => sum + (Number(s.stock) || 0), 0);
                  return (
                    <div key={cIdx} className="border border-dark-gray rounded-sm p-3 bg-off-black space-y-3">
                      <div className="flex flex-wrap items-center gap-2 justify-between">
                        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                          <input
                            type="color"
                            value={cg.hex}
                            onChange={(e) =>
                              setColorVariants((prev) =>
                                prev.map((item, idx) => (idx === cIdx ? { ...item, hex: e.target.value } : item))
                              )
                            }
                            className="h-9 w-10 bg-charcoal border border-dark-gray rounded-sm cursor-pointer p-0.5 shrink-0"
                          />
                          <input
                            type="text"
                            required
                            value={cg.name}
                            onChange={(e) =>
                              setColorVariants((prev) =>
                                prev.map((item, idx) => (idx === cIdx ? { ...item, name: e.target.value } : item))
                              )
                            }
                            placeholder="Colour Name (e.g. Black)"
                            className="h-9 px-3 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-xs flex-1"
                          />
                          <input
                            type="text"
                            value={cg.hex}
                            onChange={(e) =>
                              setColorVariants((prev) =>
                                prev.map((item, idx) => (idx === cIdx ? { ...item, hex: e.target.value } : item))
                              )
                            }
                            className="h-9 w-24 px-2 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-xs font-mono"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-light-gray">
                            Stock: <span className="text-lime font-bold">{colorTotalStock}</span>
                          </span>
                          {colorVariants.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setColorVariants((prev) => prev.filter((_, idx) => idx !== cIdx))
                              }
                              className="text-xs text-danger hover:underline px-1.5"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Per-colour Images */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-light-gray uppercase tracking-wider">
                            Colour Images ({cg.images.length + cg.newImageFiles.length})
                          </span>
                          <label className="text-[10px] text-lime hover:underline cursor-pointer">
                            + Upload Colour Images
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              className="hidden"
                              onChange={(e) => {
                                const files = Array.from(e.target.files || []);
                                if (files.length === 0) return;
                                setColorVariants((prev) =>
                                  prev.map((item, idx) =>
                                    idx === cIdx
                                      ? { ...item, newImageFiles: [...item.newImageFiles, ...files] }
                                      : item
                                  )
                                );
                              }}
                            />
                          </label>
                        </div>
                        {(cg.images.length > 0 || cg.newImageFiles.length > 0) && (
                          <div className="flex flex-wrap gap-2">
                            {cg.images.map((url, imgIdx) => (
                              <div key={`ex-${imgIdx}`} className="relative group">
                                <img src={url} alt="" className="h-12 w-12 object-cover rounded-sm border border-dark-gray" />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setColorVariants((prev) =>
                                      prev.map((item, idx) =>
                                        idx === cIdx
                                          ? { ...item, images: item.images.filter((_, i) => i !== imgIdx) }
                                          : item
                                      )
                                    )
                                  }
                                  className="absolute -top-1 -right-1 h-4 w-4 bg-danger text-white rounded-full text-[9px] flex items-center justify-center"
                                >
                                  ✕
                                </button>
                              </div>
                            ))}
                            {cg.newImageFiles.map((file, imgIdx) => (
                              <div key={`new-${imgIdx}`} className="relative group">
                                <img
                                  src={URL.createObjectURL(file)}
                                  alt=""
                                  className="h-12 w-12 object-cover rounded-sm border border-lime/40"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setColorVariants((prev) =>
                                      prev.map((item, idx) =>
                                        idx === cIdx
                                          ? { ...item, newImageFiles: item.newImageFiles.filter((_, i) => i !== imgIdx) }
                                          : item
                                      )
                                    )
                                  }
                                  className="absolute -top-1 -right-1 h-4 w-4 bg-danger text-white rounded-full text-[9px] flex items-center justify-center"
                                >
                                  ✕
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Quick Size Chips */}
                      <div className="flex flex-wrap gap-1">
                        {PRESET_SIZES.map((sz) => {
                          const exists = cg.sizes.some((s) => s.size === sz);
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => {
                                setColorVariants((prev) =>
                                  prev.map((item, idx) => {
                                    if (idx !== cIdx) return item;
                                    if (exists) {
                                      return { ...item, sizes: item.sizes.filter((s) => s.size !== sz) };
                                    }
                                    return {
                                      ...item,
                                      sizes: [
                                        ...item.sizes,
                                        { size: sz, stock: 0, sku: "", barcode: "", price_override: "", sale_price_override: "", is_active: true },
                                      ],
                                    };
                                  })
                                );
                              }}
                              className={`h-6 px-2 text-[10px] font-bold rounded-sm border transition ${
                                exists
                                  ? "bg-lime/20 border-lime text-lime"
                                  : "bg-charcoal border-dark-gray text-mid-gray hover:text-white"
                              }`}
                            >
                              {exists ? "✓ " : "+ "}{sz}
                            </button>
                          );
                        })}
                      </div>

                      {/* Size Variant Rows */}
                      <div className="space-y-1.5">
                        {cg.sizes.map((szRow, sIdx) => (
                          <div
                            key={sIdx}
                            className={`grid grid-cols-12 gap-1.5 items-center bg-charcoal/50 p-1.5 rounded-sm border ${
                              szRow.is_active ? "border-dark-gray" : "border-dark-gray/40 opacity-50"
                            }`}
                          >
                            <span className="col-span-2 font-display text-xs text-white pl-1">{szRow.size}</span>
                            <input
                              type="number"
                              min={0}
                              value={szRow.stock}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value) || 0);
                                setColorVariants((prev) =>
                                  prev.map((item, idx) =>
                                    idx === cIdx
                                      ? {
                                          ...item,
                                          sizes: item.sizes.map((s, i) => (i === sIdx ? { ...s, stock: val } : s)),
                                        }
                                      : item
                                  )
                                );
                              }}
                              placeholder="Qty"
                              title="Stock"
                              className="col-span-2 h-7 px-1.5 bg-off-black border border-dark-gray rounded-sm text-xs text-white text-center"
                            />
                            <input
                              type="text"
                              value={szRow.sku}
                              onChange={(e) => {
                                const val = e.target.value;
                                setColorVariants((prev) =>
                                  prev.map((item, idx) =>
                                    idx === cIdx
                                      ? {
                                          ...item,
                                          sizes: item.sizes.map((s, i) => (i === sIdx ? { ...s, sku: val } : s)),
                                        }
                                      : item
                                  )
                                );
                              }}
                              placeholder="SKU"
                              title="Variant SKU"
                              className="col-span-3 h-7 px-1.5 bg-off-black border border-dark-gray rounded-sm text-[11px] text-white font-mono"
                            />
                            <input
                              type="number"
                              value={szRow.price_override}
                              onChange={(e) => {
                                const val = e.target.value;
                                setColorVariants((prev) =>
                                  prev.map((item, idx) =>
                                    idx === cIdx
                                      ? {
                                          ...item,
                                          sizes: item.sizes.map((s, i) => (i === sIdx ? { ...s, price_override: val } : s)),
                                        }
                                      : item
                                  )
                                );
                              }}
                              placeholder="Price ₹"
                              title="Variant Price Override"
                              className="col-span-2 h-7 px-1.5 bg-off-black border border-dark-gray rounded-sm text-[11px] text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setColorVariants((prev) =>
                                  prev.map((item, idx) =>
                                    idx === cIdx
                                      ? {
                                          ...item,
                                          sizes: item.sizes.map((s, i) =>
                                            i === sIdx ? { ...s, is_active: !s.is_active } : s
                                          ),
                                        }
                                      : item
                                  )
                                )
                              }
                              className={`col-span-2 h-7 text-[10px] rounded-sm border ${
                                szRow.is_active
                                  ? "border-lime/40 text-lime bg-lime/10"
                                  : "border-dark-gray text-mid-gray"
                              }`}
                            >
                              {szRow.is_active ? "Active" : "Off"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setColorVariants((prev) =>
                                  prev.map((item, idx) =>
                                    idx === cIdx
                                      ? { ...item, sizes: item.sizes.filter((_, i) => i !== sIdx) }
                                      : item
                                  )
                                )
                              }
                              className="col-span-1 text-center text-mid-gray hover:text-danger text-xs"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Custom size input for this colour */}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newVariantSizeInputs[cIdx] || ""}
                          onChange={(e) =>
                            setNewVariantSizeInputs((prev) => ({ ...prev, [cIdx]: e.target.value.toUpperCase() }))
                          }
                          placeholder="Custom size (e.g. 30, 32, ONESIZE)"
                          className="flex-1 h-8 px-2 bg-charcoal border border-dark-gray rounded-sm text-white text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const label = (newVariantSizeInputs[cIdx] || "").trim().toUpperCase();
                            if (!label) return;
                            setColorVariants((prev) =>
                              prev.map((item, idx) => {
                                if (idx !== cIdx || item.sizes.some((s) => s.size === label)) return item;
                                return {
                                  ...item,
                                  sizes: [
                                    ...item.sizes,
                                    { size: label, stock: 0, sku: "", barcode: "", price_override: "", sale_price_override: "", is_active: true },
                                  ],
                                };
                              })
                            );
                            setNewVariantSizeInputs((prev) => ({ ...prev, [cIdx]: "" }));
                          }}
                          className="h-8 px-3 bg-charcoal border border-dark-gray hover:border-lime text-xs text-light-gray hover:text-lime rounded-sm"
                        >
                          Add Size
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tags Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-light-gray uppercase tracking-widest font-bold">
                    Tags
                  </label>
                  <span className="text-[10px] text-mid-gray">
                    Select presets or add custom tags
                  </span>
                </div>

                {/* Preset tags chips */}
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {PRESET_TAGS.map((tag) => {
                    const active = tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`h-7 px-2.5 text-xs font-bold rounded-sm border transition-all ${
                          active
                            ? "bg-lime/20 border-lime text-lime font-bold"
                            : "bg-charcoal border-dark-gray text-mid-gray hover:border-white hover:text-white"
                        }`}
                      >
                        {active ? "✓ " : "+ "}{tag}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Custom Tags (if any) */}
                {tags.filter((t) => !PRESET_TAGS.includes(t)).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {tags
                      .filter((t) => !PRESET_TAGS.includes(t))
                      .map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-bold rounded-sm border bg-lime/10 border-lime/30 text-lime"
                        >
                          {tag}
                          <button
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className="text-mid-gray hover:text-danger ml-1"
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                  </div>
                )}

                {/* Custom tag input */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTagLabel}
                    onChange={(e) => setNewTagLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomTag(newTagLabel);
                      }
                    }}
                    placeholder="Custom tag (e.g. Winter Wear, Graphic…)"
                    className="flex-1 h-9 px-3 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => addCustomTag(newTagLabel)}
                    className="h-9 px-3 bg-charcoal border border-dark-gray hover:border-lime text-xs text-light-gray hover:text-lime rounded-sm transition-colors font-bold"
                  >
                    Add Tag
                  </button>
                </div>
              </div>


              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-light-gray uppercase tracking-widest">
                    Default Product Images
                  </label>
                  <span className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded-sm ${
                    imageFiles.length >= 5 ? "bg-lime/20 text-lime border border-lime/40" : "bg-charcoal text-mid-gray border border-dark-gray"
                  }`}>
                    {existingImages.length + imageFiles.length}
                  </span>
                </div>

                {existingImages.length > 0 && (
                  <div className="grid grid-cols-5 gap-2 mb-2">
                    {existingImages.map((url, idx) => (
                      <div key={`ex-${idx}`} className="relative group">
                        <img src={url} alt="" className="h-14 w-full object-cover rounded-sm border border-dark-gray" />
                        <button
                          type="button"
                          onClick={() => setExistingImages((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute -top-1.5 -right-1.5 h-4 w-4 bg-danger text-white rounded-full text-[9px] font-bold flex items-center justify-center"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Thumbnails */}
                {imageFiles.length > 0 && (
                  <div className="grid grid-cols-5 gap-2 mb-2">
                    {imageFiles.map((file, idx) => {
                      const url = URL.createObjectURL(file);
                      return (
                        <div key={idx} className="relative group">
                          <img
                            src={url}
                            alt={`preview-${idx}`}
                            className="h-14 w-full object-cover rounded-sm border border-dark-gray group-hover:border-lime/50 transition-colors"
                          />
                          {idx === 0 && (
                            <span className="absolute bottom-0 left-0 right-0 text-center text-[8px] font-bold uppercase tracking-widest bg-lime/90 text-black py-0.5 rounded-b-sm">
                              Primary
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => removeImageFile(idx)}
                            className="absolute -top-1.5 -right-1.5 h-4 w-4 bg-danger text-white rounded-full text-[9px] font-bold flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg"
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* File input — hidden when 5 reached */}
                {imageFiles.length < 5 ? (
                  <label className="flex items-center justify-center gap-2 h-10 w-full bg-charcoal border border-dashed border-dark-gray hover:border-lime/60 rounded-sm cursor-pointer transition-colors group">
                    <span className="text-xs text-mid-gray group-hover:text-lime transition-colors">
                      {imageFiles.length === 0 ? "📎 Click to add images (up to 5)" : "＋ Add more images"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => handleImageFilesChange(e.target.files)}
                    />
                  </label>
                ) : (
                  <div className="flex items-center justify-center h-10 w-full bg-lime/5 border border-lime/30 rounded-sm">
                    <span className="text-xs text-lime font-bold tracking-wider">✓ Maximum 5 images reached</span>
                  </div>
                )}
                <p className="text-[10px] text-mid-gray mt-1">First image is used as the cover. Drag the files in preferred order before uploading.</p>
              </div>

              <div className="flex gap-4 pt-2">
                <MSButton
                  type="button"
                  variant="outline"
                  className="w-1/2"
                  onClick={() => setShowModal(false)}
                >
                  Cancel
                </MSButton>
                <MSButton type="submit" className="w-1/2">
                  {editingProduct ? "Save Changes" : "Create Product"}
                </MSButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STOCK EDIT MODAL */}
      {stockEditProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-off-black border border-dark-gray rounded-md p-8 space-y-5 relative shadow-2xl">
            <button
              onClick={() => setStockEditProduct(null)}
              className="absolute top-4 right-4 text-light-gray hover:text-white font-bold"
            >
              ✕
            </button>
            <div>
              <p className="font-display tracking-[0.3em] text-xs text-lime">MANSEEK ADMIN</p>
              <h2 className="font-display text-xl tracking-tight mt-1 text-white">EDIT STOCK</h2>
              <p className="text-xs text-mid-gray mt-1 truncate">{stockEditProduct.name}</p>
            </div>

            {/* Offline sale banner */}
            <div className="flex items-start gap-2 bg-amber-500/10 border border-amber-500/30 rounded-sm px-3 py-2.5">
              <span className="text-amber-400 text-sm mt-0.5">⚠</span>
              <p className="text-[11px] text-amber-300 leading-relaxed">
                Use this to manually adjust stock after an <span className="font-bold">offline sale</span> or inventory correction. Online orders update automatically.
              </p>
            </div>

            {/* Per-size qty controls */}
            <div className="space-y-2">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs text-light-gray uppercase tracking-widest">Size Quantities</p>
                <span className="text-xs font-mono text-mid-gray">
                  Total: <span className="text-lime font-bold">{Object.values(editSizeStock).reduce((a, b) => a + Number(b), 0)}</span>
                </span>
              </div>
              {Object.entries(editSizeStock).map(([size, qty]) => (
                <div key={size} className="flex items-center gap-3 bg-charcoal/50 border border-dark-gray rounded-sm px-3 py-2">
                  <span className="font-display text-sm text-white w-8">{size}</span>
                  <div className="flex items-center border border-dark-gray rounded-sm ml-auto">
                    <button
                      type="button"
                      onClick={() => setEditSizeStock(prev => ({ ...prev, [size]: Math.max(0, Number(prev[size]) - 1) }))}
                      className="h-8 w-8 grid place-items-center text-light-gray hover:text-lime text-xl leading-none"
                    >−</button>
                    <input
                      type="number"
                      min={0}
                      value={qty}
                      onChange={(e) => setEditSizeStock(prev => ({ ...prev, [size]: Math.max(0, parseInt(e.target.value) || 0) }))}
                      className="w-14 text-center bg-transparent text-white text-sm focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setEditSizeStock(prev => ({ ...prev, [size]: Number(prev[size]) + 1 }))}
                      className="h-8 w-8 grid place-items-center text-light-gray hover:text-lime text-xl leading-none"
                    >+</button>
                  </div>
                  <span className={`text-[10px] font-bold uppercase tracking-widest w-16 text-right ${
                    Number(qty) > 0 ? "text-lime" : "text-danger"
                  }`}>
                    {Number(qty) > 0 ? "In Stock" : "Sold Out"}
                  </span>
                </div>
              ))}
            </div>

            {/* Optional note */}
            <div>
              <label className="text-xs text-light-gray uppercase tracking-widest block mb-1">Note (optional)</label>
              <input
                type="text"
                value={stockNote}
                onChange={(e) => setStockNote(e.target.value)}
                placeholder="e.g. 2 sold offline at Koramangala pop-up"
                className="w-full h-9 px-3 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-xs"
              />
            </div>

            <div className="flex gap-3 pt-1">
              <MSButton
                type="button"
                variant="outline"
                className="w-1/2"
                onClick={() => setStockEditProduct(null)}
              >
                Cancel
              </MSButton>
              <MSButton className="w-1/2" onClick={handleSaveStock}>
                Save Stock
              </MSButton>
            </div>
          </div>
        </div>
      )}

      {/* EDIT TAGS MODAL */}
      {tagsEditProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-off-black border border-dark-gray rounded-md p-8 space-y-5 relative shadow-2xl">
            <button
              onClick={() => setTagsEditProduct(null)}
              className="absolute top-4 right-4 text-light-gray hover:text-white font-bold"
            >
              ✕
            </button>
            <div>
              <p className="font-display tracking-[0.3em] text-xs text-lime">MANSEEK ADMIN</p>
              <h2 className="font-display text-xl tracking-tight mt-1 text-white">EDIT TAGS</h2>
              <p className="text-xs text-mid-gray mt-1 truncate">{tagsEditProduct.name}</p>
            </div>

            <div className="space-y-4">
              {/* Preset tags selection */}
              <div>
                <p className="text-xs text-light-gray uppercase tracking-widest mb-2 font-bold">Preset Tags</p>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_TAGS.map((tag) => {
                    const active = editTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleEditTag(tag)}
                        className={`h-7 px-2.5 text-xs font-bold rounded-sm border transition-all ${
                          active
                            ? "bg-lime/20 border-lime text-lime font-bold"
                            : "bg-charcoal border-dark-gray text-mid-gray hover:border-white hover:text-white"
                        }`}
                      >
                        {active ? "✓ " : "+ "}{tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected custom tags */}
              {editTags.filter((t) => !PRESET_TAGS.includes(t)).length > 0 && (
                <div>
                  <p className="text-xs text-light-gray uppercase tracking-widest mb-2 font-bold">Custom Tags</p>
                  <div className="flex flex-wrap gap-1.5">
                    {editTags
                      .filter((t) => !PRESET_TAGS.includes(t))
                      .map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-bold rounded-sm border bg-lime/10 border-lime/30 text-lime"
                        >
                          {tag}
                          <button
                            type="button"
                            onClick={() => toggleEditTag(tag)}
                            className="text-mid-gray hover:text-danger ml-1"
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                  </div>
                </div>
              )}

              {/* Add custom tag input */}
              <div className="space-y-1">
                <label className="text-xs text-light-gray uppercase tracking-widest block font-bold">Add Custom Tag</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editNewTagLabel}
                    onChange={(e) => setEditNewTagLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addEditCustomTag(editNewTagLabel);
                      }
                    }}
                    placeholder="Custom tag (e.g. Winter Wear, Graphic…)"
                    className="flex-1 h-9 px-3 bg-charcoal border border-dark-gray rounded-sm text-white focus:border-lime focus:outline-none text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => addEditCustomTag(editNewTagLabel)}
                    className="h-9 px-3 bg-charcoal border border-dark-gray hover:border-lime text-xs text-light-gray hover:text-lime rounded-sm transition-colors font-bold"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <MSButton
                type="button"
                variant="outline"
                className="w-1/2"
                onClick={() => setTagsEditProduct(null)}
              >
                Cancel
              </MSButton>
              <MSButton className="w-1/2" onClick={handleSaveTags}>
                Save Tags
              </MSButton>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION POPUP MODAL FOR DELETION */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-off-black border border-danger/30 rounded-md p-8 space-y-6 relative shadow-2xl animate-in zoom-in-95 duration-150">
            <button
              onClick={() => setProductToDelete(null)}
              className="absolute top-4 right-4 text-light-gray hover:text-white font-bold"
            >
              ✕
            </button>
            <div className="text-center space-y-2">
              <p className="font-display tracking-[0.3em] text-xs text-danger">WARNING</p>
              <h2 className="font-display text-2xl tracking-tight text-white uppercase">DELETE PRODUCT?</h2>
              <p className="text-sm text-light-gray">
                Are you sure you want to delete <span className="text-white font-bold">{productToDelete.name}</span>?
              </p>
              <p className="text-xs text-mid-gray bg-charcoal/30 p-3 border border-dark-gray/30 rounded-sm">
                This action is a soft-delete: it keeps historical orders intact in your database but removes the product from the customer storefront catalog immediately.
              </p>
            </div>
            <div className="flex gap-4 pt-2">
              <MSButton
                type="button"
                variant="outline"
                className="w-1/2"
                onClick={() => setProductToDelete(null)}
              >
                Cancel
              </MSButton>
              <button
                onClick={handleDeleteProduct}
                className="w-1/2 h-11 bg-danger/20 hover:bg-danger text-danger hover:text-white border border-danger/40 rounded-sm font-display tracking-widest text-xs uppercase transition-all duration-200"
              >
                Delete Product
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
