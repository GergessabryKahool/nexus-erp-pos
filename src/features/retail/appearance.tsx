'use client';

import { Check, Settings as SettingsIcon } from "lucide-react";
import type { Lang, Settings } from '@/features/retail/models';
import { Field } from '@/features/retail/ui-states';
import { defaultSettings } from '@/features/retail/utilities';
import { appearancePresets, defaultAppearanceColors } from '@/features/retail/appearance-presets';
import { findAppearancePreset } from '@/features/retail/appearance-colors';

export function DesignControls({ lang, theme, settings, setSettings }: {
    lang: Lang;
    theme: 'light' | 'dark';
    settings: Settings;
    setSettings: (s: Settings) => void;
}) {
    const ar = lang === 'ar';
    const patch = (next: Partial<Settings>) => setSettings({ ...settings, ...next });
    const selectedPreset = findAppearancePreset(settings)?.id;
    return <section className="card design-controls">
    <div className="card-head"><div><h3>{ar ? 'إعدادات تجربة الواجهة' : 'Interface experience'}</h3><p>{ar ? 'تفضيلات عرض خاصة بحسابك. إعدادات الموقع العامة موجودة في الأقسام أدناه.' : 'Personal display preferences for your account. Site-wide settings are managed in the sections below.'}</p></div><span className="status ok">{ar ? 'معاينة مباشرة' : 'Live preview'}</span></div>
    <div className="design-presets" role="group" aria-label={ar ? 'قوالب الألوان' : 'Color presets'}>
      {appearancePresets.map(item => <button type="button" key={item.id} className={`design-preset ${selectedPreset === item.id ? 'selected' : ''}`} onClick={() => patch(item.colors[theme])}><i style={{ background: item.colors[theme].primaryColor }}/><i style={{ background: item.colors[theme].accentColor }}/><span>{ar ? item.ar : item.en}</span></button>)}
    </div>
    <div className="form-grid design-control-grid">
      <Field label={ar ? 'حجم النص' : 'Text size'}><div className="range-setting"><input type="range" min="90" max="115" step="5" value={settings.fontScale} onChange={e => patch({ fontScale: Number(e.target.value) })}/><output>{settings.fontScale}%</output></div></Field>
      <Field label={ar ? 'عرض القائمة الجانبية' : 'Sidebar width'}><div className="range-setting"><input type="range" min="250" max="340" step="10" value={settings.sidebarWidth} onChange={e => patch({ sidebarWidth: Number(e.target.value) })}/><output>{settings.sidebarWidth}px</output></div></Field>
      <Field label={ar ? 'عرض مساحة العمل' : 'Workspace width'}><select value={settings.contentWidth} onChange={e => patch({ contentWidth: e.target.value as Settings['contentWidth'] })}><option value="standard">{ar ? 'مريح' : 'Comfortable'}</option><option value="wide">{ar ? 'عريض' : 'Wide'}</option><option value="full">{ar ? 'ملء الشاشة' : 'Full width'}</option></select></Field>
      <Field label={ar ? 'استدارة الحقول والأزرار' : 'Control corner radius'}><div className="range-setting"><input type="range" min="6" max="20" step="1" value={settings.controlRadius} onChange={e => patch({ controlRadius: Number(e.target.value) })}/><output>{settings.controlRadius}px</output></div></Field>
      <label className="site-setting-toggle"><span><b>{ar ? 'عرض تأثيرات الحركة' : 'Show motion effects'}</b><small>{ar ? 'انتقالات الصفحات وتأثيرات الزجاج والأزرار. تُحفظ لحسابك فقط.' : 'Page transitions and glass and button effects. Saved for your account only.'}</small></span><input type="checkbox" checked={settings.showAnimations} onChange={e => patch({ showAnimations: e.target.checked })}/></label>
      <label className="site-setting-toggle"><span><b>{ar ? 'الالتزام بإعداد تقليل الحركة في الجهاز' : 'Respect the device’s reduced motion setting'}</b><small>{ar ? 'ألغِ التحديد لتفعيل الحركة داخل الموقع حتى عند تقليل الحركة في الجهاز، مع تفعيل تأثيرات الحركة أعلاه.' : 'Uncheck to enable site motion even when your device reduces motion, with motion effects enabled above.'}</small></span><input type="checkbox" checked={settings.respectReducedMotion !== false} onChange={e => patch({ respectReducedMotion: e.target.checked })}/></label>
    </div>
    <div className="design-preview"><span className="design-preview-mark"><Check size={15}/></span><div><b>{ar ? 'معاينة تنسيق الواجهة' : 'Your interface preview'}</b><small>{ar ? 'تُطبق التغييرات فورًا وتُحفظ تلقائيًا في حسابك.' : 'Changes apply immediately and save automatically to your account.'}</small></div><button type="button" onClick={() => patch({ ...defaultAppearanceColors[theme], fontFamily: defaultSettings.fontFamily, borderRadius: defaultSettings.borderRadius, compactLayout: defaultSettings.compactLayout, showAnimations: defaultSettings.showAnimations, respectReducedMotion: defaultSettings.respectReducedMotion, fontScale: defaultSettings.fontScale, sidebarWidth: defaultSettings.sidebarWidth, contentWidth: defaultSettings.contentWidth, controlRadius: defaultSettings.controlRadius })}>{ar ? 'استعادة التصميم الافتراضي' : 'Reset design'}</button></div>
  </section>;
}
