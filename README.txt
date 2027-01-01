# Fusion Chemistry Care — Firebase Website

## Files
- `index.html` — website pages and forms
- `style.css` — responsive design
- `app.js` — Firebase Authentication + Firestore features
- `firestore.rules` — Firestore security rules

## 1) Firebase Authentication
Firebase Console → Authentication → Get started → Sign-in method → Email/Password → Enable.

## 2) Firestore
Firebase Console → Firestore Database → Create database.
Then open Rules, replace the rules with the contents of `firestore.rules`, and Publish. These rules let students read their own records, while only an active admin can approve applications or payments and change student/fee records.

## 3) Photos (free plan, no Firebase Storage)
Photos are shrunk in the browser and saved inside Firestore, so Storage and the Blaze plan are not needed. Videos are added as YouTube links. The home page shows the newest 24 gallery photos.

## 4) Admin account
1. Deploy the website and rules.
2. On the website, create an account with fusionchemistrycare@gmail.com and a strong password.
3. Open the verification email (check Spam) and click the link.
4. Log out and log in again. The Admin Dashboard appears.

## 5) Firebase Hosting deployment
1. Install Node.js LTS.
2. Open Command Prompt in this extracted website folder.
3. Run `npm install -g firebase-tools`, then `firebase login`.
4. The included `.firebaserc` already selects project `fusionchemistrycare-d5793`.
5. Run `firebase deploy --only hosting,firestore:rules`.
6. If Firebase asks to enable Hosting/Firestore/Storage, follow the prompts. Ensure Email/Password Authentication is enabled and the Firestore database has been created before testing admission submissions.

The included `firebase.json` configures Hosting to publish this folder and deploys the Firestore rules.

## 6) Payment handling
This version uses manual bKash/Nagad Send Money + Transaction ID submission. Admin must check the transaction in the relevant mobile financial service account before approving it in Admin Dashboard. Approval updates the student's fee balance and creates a receipt record in Firestore.
The numbers currently configured in `app.js` are:
- bKash Personal: 01921774438
- Nagad Personal: 01921774438
Edit the `PAYMENT` object near the top of `app.js` if either number changes.

This is NOT an automated payment gateway. Do not approve based only on a screenshot or unverified Transaction ID. Never share your Firebase private service-account key. The Firebase web config/API key is designed to be included in a web app; Firestore Rules and Authentication protect the data.

## 7) Monthly fee assignment
In Admin Dashboard, use the student's UID from the student list and choose a month and amount. One fee record is created for that student and month. If you need to change a fee, update the amount and submit again; already-approved paid amount is preserved.

## Notes / current limitations
- Admission form submissions include student photo, date of birth, parents/guardian details, course, academic year (2026-2027 through 2030-2031), institution, class, previous exam/result and address; admin can approve applications.
- Student profiles and fees are private to the student and admins under the included rules.
- Payment submission security rules verify that the fee belongs to the signed-in student, the month matches, and the submitted amount does not exceed the outstanding balance. Admin approval also checks the fee owner and month before crediting the balance.
- Receipt records are stored in Firestore. Approved payments have an official FCC-branded invoice in student and admin payment history. The invoice reads the matching immutable receipt from Firestore; use PDF Download to create a full-color single-page A4 PDF directly on the device. Pending and rejected payments cannot produce invoices.
- PDF notes, video hosting, automated email/SMS notices, and online gateway integration are not configured yet. Photos are stored in Firestore.
- For public launch, add Firebase App Check, configure authorized domains in Authentication, review privacy/consent text, and test using a separate student account.


ওয়েবসাইটে যুক্ত করা ছবি:
- logo.webp : Fusion Chemistry Care-এর লোগো
- director-suson-biswas.jpg : প্রতিষ্ঠান প্রধানের ছবি

পেমেন্ট নম্বর:
- bKash Personal Send Money: 01921774438
- Nagad Personal Send Money: 01921774438
শিক্ষার্থী Send Money করার পর Sender Number ও Transaction ID জমা দেবে; অ্যাডমিন যাচাই করে অনুমোদন করবেন।


## 8) Notice board, scrolling news, gallery and live classes
The updated website adds public Firestore collections:
- `notices` — notice title and details
- `news` — scrolling headline ticker
- `galleryPhotos` — public photo gallery metadata
- `galleryVideos` — YouTube links or uploaded video URLs
- `liveClasses` — class title, date/time, meeting link and details

Only an account whose UID is manually added to the `admins` collection with `active: true` can publish content from the Admin Dashboard. Website visitors can read the published content without logging in.

Gallery photos are saved in Firestore; videos are YouTube links. Live classes accept HTTPS Google Meet/Zoom links.

IMPORTANT: After replacing the website files, deploy BOTH Hosting and the updated rules:
`firebase deploy --only hosting,firestore:rules`

After deployment, sign in using the admin account and use the new content forms in the Admin Dashboard.

Payment options: bKash and Nagad Personal Send Money to 01921774438. Students may also submit an Office Cash payment with a mandatory photo or image scan of the physical receipt issued by the teacher. Office cash is credited only after an admin verifies both the receipt and actual funds received; an FCC receipt number is generated on approval. Digital payments require sender phone and Transaction ID.


## Current package check (2026-12-28)
- JavaScript module syntax and Firebase JSON configuration were checked locally.
- Firebase CLI is not installed in this environment, and no Firebase account session is available here, so deployment has not been performed.
- Payment validation was strengthened to prevent a student from submitting a payment against another student's fee record or an amount above their remaining balance.
- Before public launch, follow sections 1–5 above, create the first student account, and manually add its UID to `admins` as described in section 4. Test using a separate student account.


## Admission fee confirmation workflow
- The teacher opens Admissions, reviews an application, and enters the student's individual one-time fee. The application is marked awaiting payment; a private fee card is shown on the student's home, profile, and portal.
- The student pays separately to the documented bKash/Nagad number or hands cash to the teacher. For digital payment, submit the sending mobile number and at least one of a transaction ID or a receipt screenshot (JPG/PNG/WEBP, max 8 MB input; compressed JPEG stored in the private Firestore payment document). For Office Cash, the teacher issues a physical receipt; the student must upload its clear photo or image scan (JPG, PNG, WEBP, max 8 MB). Cash has no digital transaction ID.
- The teacher opens Payments, sees the evidence, checks the actual payment independently, and approves or rejects. Approval of an admission fee atomically updates the fee balance, confirms admission, and issues a receipt number. Rejection permits a fresh submission. Pending payment requests cannot be overwritten, and amounts cannot be changed while awaiting review. Monthly fees remain separate.
- The numbers already documented on the site are reused; this is not a payment gateway, and students should verify the institution's destination number before sending money. Do not submit PINs or OTPs.
- Publish the repository's updated Firestore rules before accepting public payment proof: Firebase Console > Firestore Database > Rules > Publish, or authenticated CLI `firebase deploy --only firestore:rules --project fusionchemistrycare-d5793`. Also deploy the updated website in Vercel. In the admin Admissions tab, tap the enable button after the new rules have been published, then reload if necessary. The new admission fee flow is intentionally hidden and legacy admission review remains available until this enablement is completed. The updated rules require the correct admission fee amount, the current request ID, and proper payment evidence; the old rules alone are not equivalent.


## Monthly duplicate-payment protection
- Deploy the updated website first, then publish the updated Firestore rules. The older rules remain supported by the website with a deterministic monthly submission ID, reducing accidental duplicate requests from simultaneous tabs; full server-side protection requires the new rules.
- After the new rules are published, new monthly requests pause until an admin opens Payments, resolves all pre-existing monthly pending submissions (verify real funds; reject duplicates), and clicks the monthly-payment safety enable button. This explicit migration step prevents older, randomly identified requests from racing with the new protected requests. Admission payments remain independent and continue as usual.
- Once enabled, each monthly fee has its own private Firestore lock. Creating a payment submission and acquiring that lock must occur atomically. A pending request blocks all additional monthly requests for that same fee, even across tabs or by directly calling Firebase. Approval or rejection releases the review cycle, allowing another legitimate partial payment or retry. Existing receipts and historical submissions are retained.
- Publish rules from the repository using Firebase Console > Firestore Database > Rules > Publish or `firebase deploy --only firestore:rules --project fusionchemistrycare-d5793`. Refresh the website after publication and activation. Do not assume client-only duplicate prevention is equivalent to the published rules.


## Mandatory cash payment receipt proof
- Both admission fees and monthly fees paid in person require a clear photo/image scan of the original, teacher-issued paper receipt. The upload is compressed to a private JPEG inside the existing payment submission record; there is no public receipt URL. The admin checks the receipt number/date/amount and the actual cash received before approving. A student cannot approve or overwrite their own proof.
- Publish the updated Firestore rules before using the new cash receipt upload flow. Older rules explicitly reject cash receipt images, so the updated interface safely disables cash submission and asks the teacher to update rules; digital bKash/Nagad payments continue to work. No new feature configuration is necessary beyond the existing admission/monthly fee activation steps.
- Any existing pending Office Cash submissions without a valid receipt image must be rejected and submitted again with the original receipt once the new rules are published. Already-approved historical payments and invoices are retained unchanged. Neither uploading a photo nor clicking submit confirms payment automatically.
