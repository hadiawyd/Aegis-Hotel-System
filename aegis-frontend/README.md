# Aegis frontend

```bash
cd aegis-frontend
npm install
cp .env.example .env.local   # set VITE_USE_MOCK=true to demo without the backend
npm run dev                  # http://localhost:5173
```

## Admin dashboard (`/admin`)

| Route | Jira | What it does | API used |
|---|---|---|---|
| `/admin` | SCRUM-53 | Reservations table, filters (status, payment, room, date range), check-in / complete / no-show, cancel with reason, record cash payment or refund | `GET /bookings`, `PUT /bookings/{id}/status`, `POST /bookings/{id}/cancel`, `PUT /bookings/{id}/payment` |
| `/admin/rooms` | SCRUM-51 | Rooms list, add/edit modal with validation, delete with confirmation (409 banner if the room has upcoming bookings) | `GET /rooms?hotelId=`, `POST /rooms`, `PUT /rooms/{id}`, `DELETE /rooms/{id}` |

Loading and status feedback (SCRUM-55 / SCRUM-35): `src/components/ui/` has `Spinner`
(`LoadingBlock`, `LoadingButton`), `Toast` (`useToast()`), `Modal` and `Alert`. All API
calls go through `src/lib/apiClient.js`, which unwraps the `{ data, meta, warnings }`
envelope and turns errors into `ApiError` (`status`, `code`, `message`, `fieldErrors`).

Admins are sent to `/admin` after login; guests who open `/admin` see an "Admins only" page.

---

# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
