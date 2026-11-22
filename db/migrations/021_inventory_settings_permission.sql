INSERT INTO permissions(code,module,name,description)
VALUES('settings.inventory','settings','تعديل سياسات المخزون','تعديل سياسات المخزون')
ON CONFLICT(code) DO UPDATE SET module=EXCLUDED.module,name=EXCLUDED.name,description=EXCLUDED.description;
