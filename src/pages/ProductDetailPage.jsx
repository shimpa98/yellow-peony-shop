import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { formatPrice, getProductPrice, getOptions, needsOptionChoice, isReserved, hasPrice, placeholderEmoji } from '../lib/product'
import { requestFlyToCart } from '../lib/motion'
import './ProductDetail.css'

export default function ProductDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { products, addToCart, toggleFavorite, isFavorite, t } = useApp()
  const [selectedOption, setSelectedOption] = useState(null)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(false)
  const [popFav, setPopFav] = useState(false)
  const [imgError, setImgError] = useState(false)
  const imageRef = useRef(null)
  const addedTimer = useRef(null)

  const product = products.find((p) => p.id === id)

  useEffect(() => {
    // Товар исчез после обновления каталога — возвращаемся в каталог
    if (products.length > 0 && !product) {
      navigate('/', { replace: true })
    }
  }, [product, products.length, navigate])

  useEffect(() => () => clearTimeout(addedTimer.current), [])

  if (!product) return null

  const options = getOptions(product)
  const choiceNeeded = needsOptionChoice(product)
  const price = getProductPrice(product, selectedOption)
  const priceText = hasPrice(product) ? formatPrice(price, t.currency) : t.requested
  const fav = isFavorite(product.id)
  const reserved = isReserved(product)

  async function handleAdd() {
    if (choiceNeeded && !selectedOption) return
    setAdding(true)
    const result = await addToCart(product.id, 1, choiceNeeded ? selectedOption : null)
    setAdding(false)
    if (result?.error) return
    requestFlyToCart({
      source: imageRef.current,
      imageUrl: product.image_url && !imgError ? product.image_url : null,
      emoji: placeholderEmoji(product.name),
    })
    setAdded(true)
    clearTimeout(addedTimer.current)
    addedTimer.current = window.setTimeout(() => setAdded(false), 1400)
  }

  async function handleToggleFav() {
    setPopFav(true)
    window.setTimeout(() => setPopFav(false), 420)
    await toggleFavorite(product.id)
  }

  const optionLabel = (opt, index) => opt.label || `${t.optionFallback} ${index + 1}`
  const isButtonDisabled =
    !product.is_available_for_order || adding || (choiceNeeded && !selectedOption)

  return (
    <div className="page product-detail-page">
      <button type="button" className="back-link" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
        ← {t.back}
      </button>

      <div className="product-detail">
        <div className="product-detail-image" ref={imageRef}>
          {product.image_url && !imgError ? (
            <img src={product.image_url} alt={product.name} onError={() => setImgError(true)} />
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
        </div>

        <div className="product-detail-info">
          <h1 className="product-detail-name">{product.name}</h1>

          {product.description && <p className="product-detail-description">{product.description}</p>}

          <div className="product-detail-price">
            <span className="price-value">
              {choiceNeeded && hasPrice(product) && <span className="price-from">{t.from} </span>}
              {priceText}
            </span>
            {reserved ? (
              <span className="stock-status out-of-stock">{t.reserved}</span>
            ) : product.is_available_for_order ? (
              <span className="stock-status in-stock">{t.inStock}</span>
            ) : (
              <span className="stock-status out-of-stock">{t.outOfStock}</span>
            )}
          </div>

          {choiceNeeded && (
            <div className="product-detail-options">
              <h3>{t.chooseOption}</h3>
              {options.map((opt, index) => {
                const label = optionLabel(opt, index)
                const isSelected = selectedOption === label
                const optionPrice = hasPrice(product)
                  ? formatPrice(opt.price, t.currency) ?? t.requested
                  : t.requested

                return (
                  <button
                    key={label}
                    type="button"
                    className={`option-card${isSelected ? ' active' : ''}`}
                    onClick={() => setSelectedOption(label)}
                  >
                    <div className="option-header">
                      <span className="option-name">{label}</span>
                      <span className="option-price">{optionPrice}</span>
                    </div>
                    {opt.description && <p className="option-description">{opt.description}</p>}
                  </button>
                )
              })}
            </div>
          )}

          <button
            type="button"
            className={`btn-primary btn-full btn-add-cart${added ? ' is-added' : ''}`}
            onClick={handleAdd}
            disabled={isButtonDisabled}
          >
            {adding ? '...' : added ? `✓ ${t.addedToCart}` : t.addToCart}
          </button>
        </div>
      </div>
    </div>
  )
}
