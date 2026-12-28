import { useState } from 'react'
import { useApp } from '../context/useApp'
import ProductCard from '../components/ProductCard'
import './Catalog.css'

const PAGE_SIZE = 30

export default function CatalogPage() {
  const { products, categories, loading, t } = useApp()
  const [activeCategory, setActiveCategory] = useState(null)
  const [search, setSearch] = useState('')
  const [visible, setVisible] = useState(PAGE_SIZE)

  // при смене категории/поиска сбрасываем порцию (это обработчики, не эффекты)
  function selectCategory(id) {
    setActiveCategory(id)
    setVisible(PAGE_SIZE)
  }

  function updateSearch(value) {
    setSearch(value)
    setVisible(PAGE_SIZE)
  }

  if (loading) {
    return (
      <div className="page catalog-page">
        <div className="empty-state">
          <span>🌸</span>
          <p>{t.loading}</p>
        </div>
      </div>
    )
  }

  const filtered = products
    .filter((p) => {
      const matchCategory = !activeCategory || p.category_id === activeCategory
      const matchSearch = !search || p.name.toLowerCase().includes(search.toLowerCase())
      return matchCategory && matchSearch
    })
    .sort((a, b) => {
      // Сначала то, что можно заказать, затем по алфавиту
      const aAvailable = a.is_available_for_order !== false && a.in_stock
      const bAvailable = b.is_available_for_order !== false && b.in_stock

      if (aAvailable && !bAvailable) return -1
      if (!aAvailable && bAvailable) return 1

      return a.name.localeCompare(b.name, 'ru')
    })

  const shown = filtered.slice(0, visible)
  const hidden = filtered.length - shown.length

  return (
    <div className="page catalog-page">
      <header className="page-header">
        <h1>{t.catalogTitle}</h1>
        <p className="page-subtitle">{t.catalogSubtitle}</p>
      </header>

      <div className="catalog-toolbar">
        <div className="search-bar">
          <svg className="search-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m20 20-3.8-3.8" />
          </svg>
          <input
            type="search"
            placeholder={t.searchPlaceholder}
            value={search}
            onChange={(e) => updateSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="search-clear" onClick={() => updateSearch('')} aria-label="Очистить">
              ✕
            </button>
          )}
        </div>

        <div className="category-filter">
          <button
            type="button"
            className={`category-chip${!activeCategory ? ' active' : ''}`}
            onClick={() => selectCategory(null)}
          >
            {t.all}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`category-chip${activeCategory === cat.id ? ' active' : ''}`}
              onClick={() => selectCategory(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <span>🌿</span>
          <p>{t.productsNotFound}</p>
        </div>
      ) : (
        <>
          <div className="product-grid">
            {shown.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          {hidden > 0 && (
            <button type="button" className="show-more" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
              {t.showMore} · {hidden}
            </button>
          )}
        </>
      )}
    </div>
  )
}
