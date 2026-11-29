# MurgiRates AI Studio dashboard

Admin dashboard for the studio: today's verified rates, the video queue,
published videos, error logs and the pause / auto-publish switches.

- Built with Next.js, TypeScript and Tailwind CSS.
- Reads rates through the read-only database login (view `studio_rates`).
- Reads and writes only the `studio_*` tables through the studio login.
- Everything is behind a login. Passwords and database details are set as
  environment variables (see `.env.example`) and are never stored in this repo.

Run locally:

    npm install
    npm run dev

(needs a `.env.local` file with the variables listed in `.env.example`).
