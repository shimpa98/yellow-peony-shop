import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { formatPrice, getProductPrice, getOptions, needsOptionChoice, isReserved, hasPrice, placeholderEmoji } from '../lib/product'
import './ProductCard.css'

export default function ProductCard({ product, compact = false, stagger = 0 }) {
  const { toggleFavorite, isFavorite, t } = useApp()
  const [imgError, setImgError] = useState(false)
  const [popFav, setPopFav] = useState(false)

  const options = getOptions(product)
  const multi = needsOptionChoice(product)
  const price = getProductPrice(product)
  const priceText = hasPrice(product) ? formatPrice(price, t.currency) : t.requested
  const fav = isFavorite(product.id)
  const reserved = isReserved(product)

  async function handleToggleFav(e) {
    e.preventDefault()
    e.stopPropagation()
    setPopFav(true)
    window.setTimeout(() => setPopFav(false), 420)
    await toggleFavorite(product.id)
  }

  const showChips = multi && options.some((o) => o.label)

  return (
    <Link
      to={`/product/${product.id}`}
      className={`product-card${compact ? ' compact' : ''}`}
      style={{ '--stagger': stagger }}
    >
      <div className="product-image-wrap">
        {product.image_url && !imgError ? (
          <img
            src={product.image_url}
            alt={product.name}
            className="product-image"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="product-image-placeholder">{placeholderEmoji(product.name)}</div>
        )}
        <button
          type="button"
          className={`fav-btn${fav ? ' active' : ''}${popFav ? ' is-popping' : ''}`}
          onClick={handleToggleFav}
          aria-label="Избранное"
        >
          {fav ? '♥' : '♡'}
        </button>
        {(!product.is_available_for_order || reserved) && (
          <span className="stock-badge">{reserved ? t.reserved : t.outOfStock}</span>
        )}
      </div>

      <div className="product-info">
        <h3 className="product-name">{product.name}</h3>
        {!compact && product.description && (
          <p className="product-desc">
            {product.description.slice(0, 60)}
            {product.description.length > 60 ? '…' : ''}
          </p>
        )}

        {showChips && (
          <div className="price-options">
            {options
              .filter((o) => o.label)
              .slice(0, 4)
              .map((opt) => (
                <span key={opt.label} className="price-option">
                  {opt.label}
                </span>
              ))}
          </div>
        )}

        <div className="product-footer">
          <span className="product-price">
            {multi && hasPrice(product) && <span className="price-from">{t.from} </span>}
            {priceText}
          </span>
        </div>
      </div>
    </Link>
  )
}
