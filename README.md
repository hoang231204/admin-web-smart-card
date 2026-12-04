# Smart Student Card — Admin Web (ReactJS + Vite)

Ứng dụng quản trị Smart Student Card độc lập xây dựng bằng **React 19 + TypeScript + Vite**, gọi trực tiếp Backend API.

## Cấu trúc thư mục

```text
admin-web/
├── index.html
├── vite.config.ts
└── src/
    ├── main.tsx          # Entry point ReactJS
    ├── App.tsx           # Layout chính & điều hướng quản trị
    ├── pages/            # Các trang (Login, Overview, Accounts)
    ├── components/       # Các component UI (Table, Pager, Badge, Drawer, Forms, Detail)
    ├── services/         # Kết nối Backend API (api.ts)
    ├── types/            # Kiểu dữ liệu TypeScript (admin.ts)
    ├── utils/            # Format, query, AID validation
    └── styles/           # CSS toàn cục và giao diện quản trị
```

## Cấu hình & Chạy local

1. Tạo file `.env` từ `.env.example` (mặc định trỏ tới `http://localhost:3000`):

```bash
cp .env.example .env
```

2. Cài đặt dependencies và chạy dev server (`http://127.0.0.1:3001`):

```bash
npm install
npm run dev
```

3. Kiểm tra & build production:

```bash
npm run typecheck
npm run lint
npm run build
```
