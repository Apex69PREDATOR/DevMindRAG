# DevMind UI

The Next.js app for connecting GitHub repositories, tracking indexing, and asking questions grounded in repository code.

## Run locally

1. Configure and start the backend from `ragBackend`. Set `FRONTEND_URL` to `http://localhost:3001` and the GitHub OAuth callback URL to `http://localhost:3000/api/auth/github/callback`.
2. Copy `.env.example` to `.env.local` if the backend is not running at `http://localhost:3000`.
3. Run `npm install` and `npm run dev` from this directory. Open `http://localhost:3001`.

The frontend talks directly to the Express API and sends its HTTP-only auth cookie with credentialed requests. The backend CORS origin must match the frontend URL.
