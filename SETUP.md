# Daily Lectio: setup steps

You set up three free accounts. They give the app a home on the web, a safe place for everyone's journal, and the AI for summaries. Plan on about 30 minutes. Once you're done, Claude connects everything and puts the app online.

## 1. Supabase (keeps the journals and handles sign-in)

1. Go to **supabase.com** and sign up (free).
2. Click **New project**. Name it `daily-lectio`, make up a database password (save it somewhere), and pick the region closest to you. Wait a minute or two while it builds.
3. In the left menu, open **SQL Editor** and click **New query**. Paste in everything from the file `supabase/schema.sql`, then press **Run**. It should say "Success".
4. In the left menu, open **Edge Functions**, then **Deploy a new function**, then **Via Editor**. Name it `summary`, delete the sample code, paste in everything from `supabase/functions/summary/index.ts`, and click **Deploy**.
5. Open **Project Settings**, then **API**. Copy the **Project URL** and the **anon public** key, and send both to Claude. They're safe to share: the database rules only let each person see their own entries.

## 2. Anthropic (the AI that writes the summaries)

1. Go to **console.anthropic.com** and sign up.
2. Open **Billing** and add a small amount of credit, such as $10.
3. Open **API Keys** and create a key. Copy it.
4. Back in Supabase, open **Edge Functions**, then **Secrets**. Add a secret named `ANTHROPIC_API_KEY` and paste in the key.

**Don't send this key to anyone, Claude included.** It only goes into Supabase.

Roughly what summaries cost: about 5 cents for a weekly summary, 10 to 15 cents for a monthly one, and up to about 40 cents for a yearly one. Each person can make up to 20 summaries a day, so nobody can run up a big bill.

## 3. GitHub (the app's home on the web)

1. Go to **github.com** and sign up (free).
2. Create a new **public** repository named `daily-lectio`. Leave it empty.
3. Connect GitHub to Claude: https://claude.ai/connect-github
4. Tell Claude your GitHub username.

Claude then uploads the app and turns on GitHub Pages. Your link will look like `https://YOURNAME.github.io/daily-lectio/`.

## After it's online

- **iPhone:** open the link in Safari, tap the Share button, then **Add to Home Screen**.
- **Laptop:** open the link in Chrome or Edge, then click the install icon in the address bar. Or just bookmark it.
- **Sharing:** send people the link. They create their own account, and their journal is private to them.
