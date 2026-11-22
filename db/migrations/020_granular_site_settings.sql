INSERT INTO permissions(code,module,name,description)
SELECT code,'settings',name,name FROM (VALUES
 ('settings.identity','تعديل بيانات المنشأة'),
 ('settings.tax','تعديل ضريبة المنتجات والعملة'),
 ('settings.sales','تعديل سياسات البيع والخصم'),
 ('settings.receipts','تعديل الفواتير والإيصالات'),
 ('settings.operations','تعديل تشغيل الموقع والكاشير')
) AS p(code,name)
ON CONFLICT(code) DO UPDATE SET module=EXCLUDED.module,name=EXCLUDED.name,description=EXCLUDED.description;
