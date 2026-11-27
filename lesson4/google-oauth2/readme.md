# Google, Яндекс и GitHub: OAuth 2.0

Полная инструкция по запуску, настройке трёх OAuth-клиентов, теория и сценарий защиты находятся в [../README.md](../README.md).

Требуется Node.js 22+.

```bash
npm install
cp .env.example .env
# Заполните .env своими Client ID / Client Secret и SESSION_SECRET.
npm start
```

Приложение: http://localhost:3000/. Проверки: `npm test`.

Форматирование: `npm run format`. Проверка форматирования: `npm run format:check`. Настройки и версия Prettier совпадают с `lesson2/variant7`.
