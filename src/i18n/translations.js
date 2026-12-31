export const translations = {
  // Always Russian interface
  loading: 'Загрузка...',
  back: 'Назад',
  currency: 'BYN', // Always Belarusian Ruble
  phonePrefix: '+375', // Always Belarus phone

  // Catalog
  catalogTitle: 'Yellow Peony',
  catalogSubtitle: 'Свежие цветы с корнем с доставкой',
  searchPlaceholder: 'Поиск растений...',
  all: 'Все',
  productsNotFound: 'Ничего не нашлось',
  showMore: 'Показать ещё',

  // Product
  addToCart: 'В корзину',
  addedToCart: 'Добавлено',
  inStock: 'В наличии',
  outOfStock: 'Нет в наличии',
  reserved: 'Под бронь',
  requested: 'Цена по запросу',
  from: 'от',
  optionFallback: 'Вариант',
  chooseOption: 'Выберите вариант:',
  needTelegram: 'Заказы принимаются через Telegram-бота @YellowPeonyBot',

  // Cart
  cartTitle: 'Корзина',
  cartEmpty: 'Корзина пуста',
  goToCatalog: 'Перейти в каталог',
  item: 'товар',
  items: 'товара',
  manyItems: 'товаров',
  total: 'Итого',
  checkout: 'Оформить заказ',
  remove: 'Удалить',

  // Checkout
  checkoutTitle: 'Оформление заказа',
  yourOrder: 'Ваш заказ',
  deliveryAddress: 'Адрес доставки',
  addressPlaceholder: 'Город, улица, дом, квартира',
  phone: 'Телефон',
  phonePlaceholder: '+375 (29) 123-45-67',
  comment: 'Комментарий к заказу',
  commentPlaceholder: 'Пожелания к букету, время доставки...',
  submitOrder: 'Подтвердить заказ',
  sending: 'Отправка...',
  addressRequired: 'Укажите адрес доставки',
  phoneRequired: 'Укажите номер телефона',
  unpricedNote: 'Позиции без цены менеджер подтвердит при обработке заказа',
  unavailableInCart: 'В корзине есть недоступные к заказу товары — удалите их',
  orderFailed: 'Не удалось оформить заказ, попробуйте ещё раз',
  orderUnavailable: 'Оформление заказов временно недоступно — корзина сохранена, попробуйте позже',
  orderUnauthorized: 'Сессия устарела — закройте магазин и откройте заново из бота',
  byRequest: 'по запросу',

  // Favorites
  favoritesTitle: 'Избранное',
  favoritesSubtitle: 'Ваши любимые растения',
  favoritesEmpty: 'Пока ничего не добавлено',
  viewCatalog: 'Смотреть каталог',

  // Profile
  profileTitle: 'Профиль',
  ordersTitle: 'Мои заказы',
  ordersEmpty: 'У вас пока нет заказов',
  orderStatus: 'Статус',
  orderDate: 'Дата',
  orderTotal: 'Сумма',
  statusNew: 'Новый',
  statusProcessing: 'В обработке',
  statusCompleted: 'Выполнен',
  statusCancelled: 'Отменён',
}

export function useTranslation() {
  // Always use Russian interface with Belarus currency and phone
  return { t: translations, lang: 'ru' }
}
