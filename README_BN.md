# ক্লাব ম্যানেজমেন্ট ওয়েবসাইট (Cloudflare Workers + D1 + R2)

এটি Cloudflare-এ চালানোর জন্য একটি **শুরু করার মতো পূর্ণাঙ্গ প্রকল্প**। PHP/cPanel প্রয়োজন নেই।
এতে সদস্য আবেদন, অ্যাডমিন লগইন, মাসিক চাঁদা, জরিমানা, আয়-ব্যয়, রিপোর্ট CSV এবং প্রিন্ট-টু-PDF ব্যবস্থা আছে।

## গুরুত্বপূর্ণ সীমাবদ্ধতা
- এই প্রকল্পে পেমেন্ট **ম্যানুয়ালি যাচাই** হবে। QR কোডে টাকা পাঠালেই পেমেন্ট নিশ্চিত হয় না।
- PDF রিপোর্ট ব্রাউজারের Print → Save as PDF দিয়ে তৈরি হবে; CSV Excel-এ খোলা যাবে।
- সদস্যদের সংবেদনশীল তথ্য/নথি ব্যবহারের আগে প্রযোজ্য আইন, অভিভাবকের সম্মতি (যদি সদস্য অপ্রাপ্তবয়স্ক হয়), এবং ক্লাবের অনুমোদন নিশ্চিত করুন।
- এটি প্রাথমিক সংস্করণ। বাস্তব সদস্যদের তথ্য নেওয়ার আগে staging-এ পরীক্ষা, HTTPS, ব্যাকআপ, অ্যাডমিন অ্যাকাউন্ট সুরক্ষা এবং গোপনীয়তা নীতি যোগ করুন।

## ফিচার
- পাবলিক সদস্য আবেদন (নাম, ফোন, ইমেইল, ঠিকানা)
- অ্যাডমিন লগইন ও আবেদন অনুমোদন/প্রত্যাখ্যান
- একই মাসিক চাঁদা সবার জন্য; মাসের ১ তারিখে due তৈরি
- ১–১৫ তারিখ পর্যন্ত জরিমানা নেই; ১৬ তারিখ থেকে অ্যাডমিন নির্ধারিত ফ্ল্যাট জরিমানা
- জরিমানা ও মাসিক চাঁদা অ্যাডমিন সেটিংস থেকে বদলানো যায়
- আয়/ব্যয় এন্ট্রি এবং ব্যালেন্স
- মাসিক/বার্ষিক রিপোর্ট, সদস্য তালিকা CSV; প্রিন্ট করে PDF
- সদস্যদের মাসভিত্তিক dues ও পেমেন্ট স্ট্যাটাস

## Cloudflare-এ সেটআপ

### ১) প্রয়োজনীয় অ্যাকাউন্ট ও টুল
Cloudflare account, Node.js (LTS), npm এবং Wrangler CLI লাগবে।
টার্মিনালে:
```bash
npm install
npx wrangler login
```

### ২) D1 ডেটাবেস
```bash
npx wrangler d1 create club-db
```
কমান্ডের output-এ database_id পাওয়া যাবে। `wrangler.toml`-এর `database_id`-তে সেটি বসান।

### ৩) R2 Bucket
```bash
npx wrangler r2 bucket create club-private-files
```
R2 এখানে ভবিষ্যতের private uploads/receipts-এর জন্য binding করা আছে। bucket public করবেন না।

### ৪) Schema চালান
```bash
npx wrangler d1 execute club-db --remote --file=./schema.sql
```

### ৫) প্রথম অ্যাডমিন তৈরি
প্রথমে Worker secret সেট করুন:
```bash
npx wrangler secret put SETUP_SECRET
```
একটি দীর্ঘ, অনুমান করা কঠিন secret দিন। তারপর deploy করার পরে একবার:
```bash
curl -X POST https://YOUR-WORKER.workers.dev/api/setup \
  -H "content-type: application/json" \
  -d '{"setupSecret":"YOUR_SETUP_SECRET","username":"admin","password":"USE_A_LONG_UNIQUE_PASSWORD"}'
```
অ্যাকাউন্ট তৈরি হলে SETUP_SECRET আর ব্যবহার করবেন না; চাইলে Dashboard থেকে secret বদলান/সরান। অ্যাডমিন পাসওয়ার্ড কাউকে দেবেন না।

### ৬) Deploy
```bash
npm run deploy
```
তারপর `https://YOUR-WORKER.workers.dev` খুলুন। Cloudflare Dashboard → Workers & Pages থেকে Worker manage করবেন; ওয়েবসাইটের ভেতরে আলাদা Admin Panel থাকবে।

### ৭) স্থানীয়ভাবে পরীক্ষা
```bash
npm run dev
```
Local D1/R2 binding-এর জন্য Wrangler-এর local environment ব্যবহার হবে।

## ব্যবহার
- প্রথমে `/` খুলে Admin Login থেকে লগইন করুন।
- Admin → Settings-এ ক্লাবের নাম, মাসিক চাঁদা এবং জরিমানা দিন।
- আবেদনগুলো Admin → Applications-এ দেখুন ও অনুমোদন করুন।
- অনুমোদিত সদস্যের মাসিক dues ১ তারিখে স্বয়ংক্রিয়ভাবে তৈরি হবে। অ্যাপ খোলার সময়ও চলতি মাসের due তৈরি করার কাজ চালায়, তাই মাসের ১ তারিখের পরে প্রথমবার খুললেও due বাদ যাবে না।
- ১৬ তারিখ থেকে জরিমানা হিসাব হবে।
- Admin → Accounts-এ আয়/ব্যয় যোগ করুন।
- Reports থেকে CSV ডাউনলোড অথবা Print → Save as PDF করুন।

## ডেটা ও নিরাপত্তা
- পাসওয়ার্ড PBKDF2 দিয়ে hash হয়।
- Admin API session token HttpOnly cookie-তে থাকে।
- R2 bucket private রাখুন।
- D1 database ও R2 data নিয়মিত backup করুন।
- ফোন, ঠিকানা, জন্মতারিখ বা নথির মতো ব্যক্তিগত তথ্য শুধু প্রয়োজন হলে নিন; অ্যাক্সেস সীমিত রাখুন।
