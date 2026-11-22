import LoadingScreen from '@/components/loading-screen';

export default function Loading() {
  return (
    <LoadingScreen
      fullscreen
      label="جارٍ تحميل الصفحة..."
      subtitle="الرجاء الانتظار، يتم تجهيز المحتوى"
    />
  );
}
