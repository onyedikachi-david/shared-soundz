# Administrator Guide — Shared Soundz Musical Consult

This guide explains how to manage the entire Shared Soundz Musical Consult website independently—without needing a developer.

## 1. Login Credentials

Go to **`/login`** (or click **Login / Account** in the top navigation bar):

- **Administrator Account**
  - **Email:** `admin@sharedsoundz.com`
  - **Password on the live site:** the `ADMIN_PASSWORD` you set in `.env` (at least 12 characters). The account stays locked until it is set.
  - **Password in local development:** `SoundzAdmin2026!`
  - **Dashboard URL:** `/admin`

- **Demo Student Account** (local development only; disabled on the live site)
  - **Email:** `student@sharedsoundz.com`
  - **Initial Password:** `Student2026!`
  - **Portal URL:** `/account`

> Change your password any time in **Content & FAQs → Password**. This signs out your other devices.

## 2. Managing the Online Music Academy

1. Open **Admin Dashboard → Academy**.
2. **View Registered Students:** Inspect every student's instrument, programme tier, country, time zone, preferred days/times, payment status (`paid` vs `pending`/`failed`), and enrolment status.
   - *Safety Rule:* The platform never marks an unpaid registration as a confirmed paid enrolment.
3. **Approve Lesson Times:** A paid student's times stay as a request until you answer them. The number beside **Online Academy** shows how many are waiting. Under **Enrolments**, press **Approve times**, choose a teacher, then either approve what the student asked for or suggest other times. The student is emailed, and can accept your suggestion or pick again from their account. Lessons are only booked once times are agreed, and a teacher cannot be booked for two students at once. Add the lesson link after approving.
4. **Assign Teachers & Update Status:** Use the dropdowns beside any student row to update their enrolment status (`confirmed`, `active`, `completed`) or assign an approved faculty teacher.
5. **Move a Lesson:** Press **Move a lesson** beside a student to pick a new day and time for one lesson. Students can also ask from their account; press **Answer move request** to approve or decline. The student is emailed either way, and the rest of the term stays the same.
6. **Add the Lesson Link:** After approving the times, create a Google Meet or Zoom room, paste its link in the **Lesson Link** column of the student's row, and click **Save**. It applies to all of that student's upcoming lessons. Until then the student sees "Lesson link coming soon". Students are not emailed when you add it.
7. **Edit Course Descriptions & Fees (No Coding):** Click **Edit** on any Piano or Violin programme to update the title, course overview, duration, lesson frequency, class format, Naira (`NGN`) fee, or international (`USD`) fee. Changes go live immediately on the Academy page and in the AI Assistant.

## 3. Managing the Music Store

1. Open **Admin Dashboard → Music Store**.
2. **Add a Product:** Fill in the product name, category, NGN & USD prices, stock quantity, description, and click **Upload Photo** to upload a product image directly from your computer.
3. **Update Inventory:** Use the **-1 Stock** / **+1 Stock** buttons or delete discontinued items. Stock automatically decrements when a customer's order payment is verified.
4. **Manage Orders:** Review paid customer orders, delivery addresses, and update statuses from `paid` → `processing` → `shipped` → `delivered`.

## 4. Managing Teacher Recruitment

1. Open **Admin Dashboard → Recruitment**.
2. Review applicant qualifications, certifications, teaching experience, biography, and optional demo links.
3. Click **Download CV** to download the applicant's PDF/DOCX resume.
4. Change application status (`under_review`, `shortlisted`, `interview_scheduled`, `approved`, `rejected`).
   - Selecting **`approved`** automatically adds the educator to your **Approved Teachers** faculty roster and displays them on the About page and teacher assignment dropdown.

## 5. Managing Website Content, FAQs, Enquiries & Backups

1. Open **Admin Dashboard → Content, FAQs & Enquiries** to edit:
   - Homepage hero headline, brand tagline, About Us heading
   - Official business email, WhatsApp number, and business location
   - FAQs (add or remove questions—automatically synced to both the Contact page and the AI Assistant)
   - Website enquiries submitted via the Contact form
2. Open **Admin Dashboard → Payments & Emails** to inspect every payment transaction reference and every automated email sent by the system.
3. Click **Download DB Backup** in the left sidebar at any time to save a complete copy of your database (`.db` file) to your computer. Uploaded CVs and product photos are not included; back up the `uploads` folder separately.

## 6. Enabling Live Payments & Emails

Edit `.env` on your server and restart the app:

- **Bachs Payments:** Set `BACHS_API_KEY` (`sk_live_...` on the live site, where checkout stays off without it; `sk_sandbox_...` for testing — supports NGN cards & bank transfer and international USD cards) and `BACHS_WEBHOOK_SECRET` (`whsec_...`).
- **Bachs Webhook Endpoint:** In your Bachs dashboard, register `https://<your-domain>/api/payments/webhooks/bachs` for `collection.succeeded`, `checkout.completed`, `collection.failed`, and `refund.paid` events.
- **Paying teachers:** Teachers withdraw from their own dashboard, and Bachs sends the money from the school's naira balance. For this to work:
  - The Bachs account must be a **registered business**. Personal accounts cannot pay other people.
  - Leave enough naira in the Bachs balance. Automatic payouts of your own balance would empty it before teachers withdraw.
  - The key needs these permissions: `connected_accounts:write`, `transfers:read`, `transfers:write`, `payouts:read` and `payouts:write`, besides payments.
  - Add `payout.paid` and `payout.failed` to the webhook above, and set its event source to `all`.
  - Bachs charges the school ₦50 for each withdrawal.
  - Dollar pay, and banks outside Nigeria, wait under **Money** for you to pay by hand. So does anything Bachs refuses, with the reason.
- **Taking your own money out:** Course and store payments collect in your Bachs balance, not on this site. In Bachs, open **Balances**, press **Withdraw**, enter the amount and pick your bank account. It costs ₦50 from a naira balance. First open **Money** here: **Taking your money out** says how much naira to leave in Bachs for teachers. It covers every course already sold, including lessons in later months. Dollar pay is shown apart, because you pay it by hand.
- **Email Delivery (SMTP):** Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `ADMIN_NOTIFICATION_EMAIL` (works with Zoho Mail, Google Workspace, Resend, or Brevo). When blank, emails are only logged in **Admin Dashboard → Payments & Emails** and never delivered. The live site needs this: students who paid before creating an account must confirm their email to see their lessons.
