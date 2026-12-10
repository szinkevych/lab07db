# Лабораторна робота № 7

Блог-система на MongoDB для предметної області «Блог-система».

## База даних

- База: `blog_system`
- Колекції: `users`, `posts`, `categories`, `post_history`, `notifications`
- Сервер: `mongodb://127.0.0.1:27017`

## Запуск

```powershell
cd C:\Users\szink\Documents\database\lab07
npm install
npm start
```

Відкрийте:

```text
http://localhost:3000
```

## Команди

```powershell
npm run seed
npm run benchmark:mongo
```

## Основні можливості

- документні схеми і JSON Schema валідація;
- 20 користувачів, 10 категорій і щонайменше 50 постів;
- агрегації топ авторів, категорій і коментарів;
- індекси пошуку і текстовий пошук;
- пагінація через `$facet`;
- теги, рейтинг, перегляди і модерація коментарів;
- вкладені коментарі і сповіщення;
- версіонування і історія редагувань;
- геолокація і пошук поруч;
- REST API і аналітична SVG-панель;
- кешування аналітики в пам'яті процесу.

## Звіт

Основний звіт:

- [docs/report_lab07.md](docs/report_lab07.md)
- [docs/relational-schema.sql](docs/relational-schema.sql)
- [docs/screenshots/](docs/screenshots/) - 52 зібрані скриншоти виконання лабораторної
