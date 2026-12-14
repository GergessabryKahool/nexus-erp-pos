> تحديث فحص التجهيز — 25 أكتوبر 2026: تُرفض قيم REPLACE_WITH النموذجية وأصول HTTPS غير الصالحة وHSTS المعطل. يلزم مسؤول نشط غير مقفول بصلاحية system.admin دائمة (يُقبل الدور المخصص)، وفرع نشط يضم مخزنًا وخزينة نشطين. [نتائج التحقق المحلي](./docs/audit/local-20261025/LOCAL_VERIFICATION.ar.md).

# تجهيز نسخة الإنتاج والتسليم

هذا الدليل يحول المشروع إلى حزمة نظيفة قابلة للنقل، ويمنع تشغيل الإنتاج بإعدادات أساسية ناقصة. لا يمكن اعتبار أي نسخة جاهزة 100% قبل إدخال دومين العميل ومفاتيح خدماته وتجربة النظام على بياناته وخادمه الفعلي.

## ما أُضيف للتجهيز

- `npm run package:production` ينشئ ZIP إنتاجًا يحتوي التطبيق والترحيلات وأدوات التشغيل فقط. يستبعد `.env.local` وملفات البيئة المعبأة، حسابات الاختبار المحلية، النسخ الاحتياطية، قواعد الاختبار، ملفات البناء والاعتماديات وملفات ZIP القديمة.
- `scripts/bootstrap-production.mjs` ينشئ أول مسؤول على قاعدة فارغة من المستخدمين، ويضبط المخزن والخزينة والوحدات. لا ينشئ منتجات أو مبيعات أو عملاء أو موردين تجريبيين، ويرفض تعيين كلمة مرور موجودة.
- `scripts/preflight-production.mjs` يفحص الأسرار، HTTPS، إعداد البريد والرسائل المطلوبة، صلاحيات PostgreSQL، كل الترحيلات، وجود المسؤول والفرع والمخزن والخزينة والوحدات، وعلامات بيانات الاختبار.
- `scripts/smoke-production.mjs` يفحص الدومين العام وHTTPS واتصال قاعدة البيانات ورؤوس الأمان بعد التشغيل.
- نسخة الإنتاج من `.env.production.example` تشرح إعداد الأسرار، الرسائل، Turbo، وقاعدة البيانات.
- الترحيل 022 يخزّن جلسات الموظفين كهاشات قابلة للإبطال، ويضيف حدود محاولات دخول مشتركة بين عمليات التطبيق. تسجيل الخروج يبطل الجلسة في PostgreSQL؛ بعد تثبيت هذا الترحيل سيحتاج المستخدمون الحاليون لتسجيل الدخول مرة أخرى.

## تجهيز السيرفر

1. جهّز خادمًا يدعم Node.js 20.12 أو أحدث، وقاعدة PostgreSQL مُدارة أو منفصلة. استخدم دور تشغيل منفصلًا يملك صلاحيات DML فقط، ودور ترحيل منفصلًا يملك مخطط قاعدة التطبيق؛ لا تستخدم superuser أو دور التطبيق لتطبيق تغييرات المخطط. استخدم TLS عند اتصال الخادم بقاعدة بعيدة.
2. من مجلد المشروع شغّل `npm.cmd run package:production`. انقل ZIP الناتج فقط إلى السيرفر، ثم فكّه في مجلد جديد. لا تنقل مجلد المشروع كاملًا أو ملف ZIP قديمًا.
3. انسخ `.env.production.example` إلى `.env.production` للتطبيق، و`.env.migrations.example` إلى ملف عمليات خاص `.env.migrations`. أدخل وصلة التطبيق في الأول ووصلة دور الترحيل في الثاني، مع دومين HTTPS ومفتاح الجلسة والبريد. لا تحمل ملف الترحيل ضمن متغيرات عملية التطبيق ولا تضع أي ملف بيئة في Git أو مجلد عام.
4. حدّد الفرع الموجود في قاعدة البيانات في `BOOTSTRAP_BRANCH_CODE`. الترحيلات الحالية تنشئ فروع `MAHATTA` و`GAMAL` و`CENTRAL`؛ راجع أسماء وأكواد الفروع الفعلية للعميل قبل اختيار أحدها.
5. ثبّت الاعتماديات ثم طبّق الترحيلات وأنشئ حساب المسؤول الأول. أوامر PowerShell:

```powershell
npm.cmd ci
$env:NODE_ENV = "production"
node --env-file=.env.migrations scripts/migrate.mjs
node --env-file=.env.production --import tsx scripts/bootstrap-production.mjs
```

على PostgreSQL مُدارة وقاعدة جديدة فارغة، أنشئ دورين من جلسة مسؤول قاعدة البيانات، ثم أدخل كلمتي المرور باستخدام `\password` حتى لا تظهرا في سطر SQL أو سجل الأوامر:

```psql
CREATE ROLE gerges_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
\password gerges_migrator
CREATE ROLE gerges_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
\password gerges_app
ALTER DATABASE gerges_pos OWNER TO gerges_migrator;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE gerges_pos TO gerges_app;
GRANT USAGE ON SCHEMA public TO gerges_app;
ALTER DEFAULT PRIVILEGES FOR ROLE gerges_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gerges_app;
ALTER DEFAULT PRIVILEGES FOR ROLE gerges_migrator IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO gerges_app;
ALTER DEFAULT PRIVILEGES FOR ROLE gerges_migrator IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO gerges_app;
```

نفّذ ذلك قبل الترحيلات على قاعدة جديدة، ثم شغّل الترحيلات بوصلة `gerges_migrator` والتهيئة والفحوص والتطبيق بوصلة `gerges_app`. هذا الإجراء ينشئ الأدوار ولا ينقل ملكية جداول قاعدة قائمة؛ ترحيل قاعدة مستخدمة يحتاج خطة ملكية ونسخة احتياطية واختبار استعادة.

إذا كانت قاعدة البيانات تعمل من Compose، فإن الملف يضم قاعدة PostgreSQL فقط؛ تطبيق Next.js يحتاج خدمة Node مستقلة. انسخ `.env.database.example` إلى `.env.database` لاستخدام أسرار تهيئة القاعدة. ينشئ `db/docker-init/01-create-app-role.sh` دورًا محدودًا للتطبيق ودورًا منفصلًا لمالك المخطط، ويترك دور تهيئة PostgreSQL مستقلًا. ملف التهيئة يعمل عند إنشاء حجم بيانات جديد فقط؛ راجع ترحيل الأدوار بعد نسخة احتياطية قبل استخدامه على قاعدة قائمة.

أدخل مؤقتًا في ملف البيئة حقول `BOOTSTRAP_ADMIN_*` و`BOOTSTRAP_BRANCH_CODE` وإعدادات المخزن والخزينة. بعد نجاح التهيئة، امسح `BOOTSTRAP_ADMIN_PASSWORD` وبقية حقول bootstrap من الملف ومن متغيرات الخدمة. لا تشغّل `npm run db:seed` على قاعدة العميل؛ هذا الأمر ينشئ بيانات اختبار ويعيد ضبط حساب `admin` عند تكراره.

## البناء والفحص والتشغيل

```powershell
npm.cmd run build
node --env-file=.env.production --env-file=.env.migrations scripts/preflight-production.mjs
npm.cmd start -- --hostname 127.0.0.1 --port 3000
```

يشغّل `preflight` من جلسة النشر التي ترى ملف الترحيلات. عملية Next.js نفسها تحتاج `.env.production` فقط، حتى لا تحمل كلمة مرور مالك المخطط أثناء التشغيل العادي.

شغّل التطبيق تحت مدير خدمات يعيد تشغيله عند تعطل العملية، واجعل reverse proxy أو خدمة الاستضافة تنهي HTTPS وتحوّل الطلبات إليه. لا تفتح منفذ التطبيق أو PostgreSQL مباشرة على الإنترنت. لو كانت الرسائل أو استعادة كلمة المرور أو Turbo ضمن نطاق العميل، فعّل مزوديها قبل اجتياز الفحص.

اضبط `TRUSTED_PROXY_HOPS` على عدد الوكلاء العكسيين الفعليين بين العميل والتطبيق. يجب أن يستبدل الوكيل `X-Forwarded-For` بعنوان اتصال موثوق أو يضيف عنوان النظير الذي تحقّق منه؛ لا تمرّر قيمة يختارها العميل كما هي. فعّل تحديدًا مشتركًا للطلبات في WAF أو بوابة الاستضافة، ثم اضبط `EDGE_RATE_LIMIT_CONFIGURED=true`. محدد التطبيق المحلي يعمل داخل عملية واحدة فقط، بينما حدود تسجيل الدخول وحساب العميل والحجز تُخزّن في PostgreSQL.

بعد ضبط DNS والشهادة وتشغيل الموقع على الدومين العام، نفّذ:

```powershell
node --env-file=.env.production scripts/smoke-production.mjs
```

يختبر هذا الأمر `/api/health` والصفحة الرئيسية ورؤوس HSTS وCSP والحماية من تضمين الصفحة. بعدها يلزم اختبار فعلي بحساب العميل: تسجيل الدخول، الصلاحيات، بيع ومرتجع، الوردية، المخزون والتحويل، استعادة كلمة المرور، تدفق الأونلاين والشحن عند استخدامه، والطباعة والباركود بأجهزة العميل.

## النسخ الاحتياطي والتشغيل اليومي

`BACKUP_DIRECTORY` يجب أن يشير إلى قرص أو مجلد خاص غير منشور من خادم الويب. شغّل النسخ دوريًا بواسطة مدير المهام أو cron، وانقل نسخة مشفرة إلى موقع منفصل. مثال:

```powershell
node --env-file=.env.production scripts/backup-local.mjs
```

اختبر الاستعادة على قاعدة منفصلة قبل الإطلاق وبعد تغييرات الترحيل؛ وجود ملف نسخة وحده لا يثبت إمكانية الاستعادة. راقب `/api/health` وسجلات التطبيق ومساحة القرص وفشل النسخ. عند تفعيل Turbo، شغّل `scripts/carrier-sync.ts` كخدمة منفصلة مستمرة باستخدام `node --env-file=.env.production --import tsx scripts/carrier-sync.ts`.

## ما لا يمكن استكماله من ملفات المشروع وحدها

يلزم من مالك التشغيل: اسم الدومين وإعداد DNS والشهادة، بيانات قاعدة إنتاجية، مفتاح Resend ونطاق مرسل موثق، مزود SMS/WhatsApp أو قرار تعطيل تجربة العميل، مفاتيح Turbo وتسجيل callback إن كان مستخدمًا، بيانات العميل الحقيقية، واعتماد سياسات الضرائب والفواتير. كذلك يجب مراجعة حسابات الاختبار التي سبق تضمين بياناتها في حزمة قديمة؛ أوقفها أو غيّر كلمات مرورها والجلسات المرتبطة بها قبل نقل قاعدة مستخدمين قديمة.

حتى تنجح هذه الخطوات على السيرفر الحقيقي وتُختبر رحلات العميل، فالمشروع مهيأ للنشر لكنه لم يُنشر ولم يُعتمد إنتاجيًا بعد.
