# Proje Geliştirme Kuralları

Bu talimatlar uygulamanın geliştirme süreci içindir; süreç ilerledikçe kurallar değişebilir.

## Kalıcı Kurallar

- **Dil:** Uygulama dili tamamen Türkçe olmalıdır (butonlar, onay pencereleri, Jarvis yanıtları, bildirimler).
- **Veri ve Özellik Korunumu:** Hiçbir mevcut özellik veya `localStorage` veri alanı kullanıcı açıkça istemedikçe silinmemelidir.
- **Hedef Cihazlar ve Yerleşim:** Hedef ana cihaz iPhone 16 Pro (402x874px, iOS Safari PWA, Dynamic Island ve alt safe-area) ve ikincil cihaz masaüstü tarayıcıdır. Hiçbir metin, kart veya buton üst üste binmemelidir.
- **Yayın Ortamı:** Proje GitHub Pages (`https://hasancan8399-ai.github.io/test/`) üzerinden sorunsuz çalışmalıdır.
- **Canlı Doğrulama:** Her görsel veya etkileşimli değişiklikten sonra dahili tarayıcı (Browser Agent) ile hem 402x874px hem 1440x900px boyutlarında canlı doğrulama yapılmalı, 0 konsol hatası olduğu doğrulanmalıdır.
- **Planlama ve Onay:** Büyük değişikliklerden önce mutlaka Implementation Plan sunulmalı ve kullanıcı onayı alınmalıdır.
