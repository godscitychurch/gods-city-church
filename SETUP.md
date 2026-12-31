# Setting up the God's City church app

Use new accounts for the church, not the school's: Supabase, GitHub and Cloudflare. All three have free plans that fit about 300 members or more. Making all three with one church email address keeps them together.

## 1. The database (Supabase)

1. Sign up at supabase.com and create a new project called `gods-city-church`. Choose a European region, which is near Ghana. Save the database password somewhere safe.
2. Open **SQL Editor**, then a new query. Paste everything in `database/001_setup.sql` and press **Run**. It must say "Success". Then do the same with `database/002_service_offerings.sql`, and then `database/004_account_choices.sql`. There is no file 003 to run, because 004 replaced it. Then run `database/005_groups_and_offices.sql`, `database/006_more_departments.sql`, `database/007_office_approval.sql`, `database/008_more_groups.sql`, `database/009_one_form_link.sql`, `database/011_photos_only_in_drive.sql`, `database/012_kinds_of_account.sql` and `database/013_church_news.sql`, in that order.
3. In **Authentication**, open the **Email** sign-in provider and turn off **Confirm email**. Supabase's own email service only writes to your project's team, so other people would never get the message. Nobody gets in without your approval, so this is safe.
4. In the project's settings, find the project's address (URL) and the **publishable** key. You need both in step 2.

## 2. The code (GitHub)

1. Sign up at github.com with the church email and create a **private** repository called `gods-city-church`.
2. Unzip the app files and upload everything inside the folder. Check that the `.github` folder went up too.
3. On GitHub, open `src/config.js`, press the pencil, and paste the Supabase address and publishable key between the quote marks. Commit the change. Never paste the secret key or the database password here.

## 3. The website (Cloudflare)

1. Sign up at cloudflare.com. Go to **Workers & Pages**, create an application, and import the GitHub repository.
2. Name it `gods-city-church`. Build command: `npm run build`. Deploy command: `npx wrangler deploy`.
3. When it finishes, Cloudflare gives you the app's address, ending in `workers.dev`. Every later change on GitHub updates the app by itself.
4. Back in Supabase, open **Authentication**, then **URL Configuration**, and paste that address as the **Site URL**.

## 4. Make yourself the administrator

1. Open the app and create an account for yourself.
2. In the Supabase SQL Editor, run this with your own email:

   ```sql
   select make_administrator('your-email@example.com');
   ```
3. Sign out and sign in again. You now see every page. Everyone else who signs up waits under **Accounts** until you approve them.
4. Your first branch is called Headquarters. Rename it under **Branches**, then **Settings**, and press **Create a branch** for each of the others.

## 5. Backups, and keeping the database awake

A free Supabase project goes to sleep after a week without use, and has no backups. The app files include a job that fixes both, every second day.

1. In Supabase press **Connect**, choose **Session pooler**, and copy the address. Put your database password in it.
2. On GitHub open the repository's **Settings**, then **Secrets and variables**, then **Actions**. Add two secrets:
   - `SUPABASE_DB_URL`: the address from step 1
   - `BACKUP_PASSWORD`: a password you make up, at least 20 characters. Keep a copy, because a backup cannot be opened without it.
3. Open the **Actions** tab, choose **Database backup and keep-awake**, and press **Run workflow**. A green tick means it works.

## 6. Forgotten passwords

"Forgot password" sends an email, so it needs an email sender. In Supabase, open the **SMTP** settings under **Authentication** and add the church's email account. Until then, that link will not work for the account holders.

## 7. The app on phones

The sign-in page has a link, **Get the app on your phone**, with steps for Android and iPhone.

- **Android:** put the file `gods-city.apk` in the `public` folder on GitHub. The page then shows a download button. The APK opens the live app, so it does not need a new version when the app changes. It only works with the web address it was built for.
- **iPhone:** iPhones cannot install an APK. People open the app in Safari, press Share, and choose **Add to Home Screen**.
- Keep the Android signing key and its password safe and private, and never put them on GitHub. A new version of the APK must be signed with the same key. `src/android.json` holds only the key's public fingerprint, which is safe to share.

## 8. Church news for members

Open **Church news** to write announcements, newsletters and blogs. For each post you choose who can read it: everyone, on the church news page, or only people with an account.

- The church news page is your app's address with `/news` at the end. It needs no account and does not lead to the sign-in page. A phone that came in through that link also opens the installed app on the news. If someone with an account needs the sign-in page on such a phone, they add `/#signin` to the app's address once.
- Members can comment with only their name. Comments wait on the **Church news** page until someone who can write posts shows or removes them. The Administrator can switch that check off there.

## Before you put in real names

- Open **Members' forms**. There is one link for the whole church. Print the code for the notice boards or send the link on WhatsApp. Members choose their branch and fill in their own profiles. You can also bring in an Excel list under **Members**.
- Open **What accounts can do** and choose what each kind of account can see and enter.
- Give each branch's Church Administrator and attendance recorder time to sign up, and approve them for the right branch.
- If a branch already has money in hand, record it once in that branch, under Tithes and giving as "Other income" with the name "Opening balance". Do the same for the welfare fund as a contribution.
- Members' photos are kept in the church's Google Drive. Open **Photos in Google Drive** and follow the steps there. Photos cannot be added before that. There is no file 010 to run, because 011 replaced it.
