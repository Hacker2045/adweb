Rankvia (demo)

Local development:
- Install dependencies: npm install
- Run the Vercel development server: npx vercel dev
- Use Node.js 22.
- Set MONGODB_URI in a local .env.local file. MONGODB_DB is optional.

Vercel deployment:
- Add MONGODB_URI in the Vercel project's Environment Variables.
- MONGODB_DB can optionally be set to "rankvia" (the default).
- Keep database credentials out of source control and chat.

MongoDB Compass is a database client, not the database server. Use the same
MongoDB Atlas connection string in Compass to inspect the shared database.

The public claim flow is still a demo. It does not collect or verify real
payments. Before a real launch, add a payment gateway, remove the sample
profiles, fill in the refund policy, and have Terms and Privacy reviewed.
