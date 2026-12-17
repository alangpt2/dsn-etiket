# DSN Etiket

Barkodlu fiyat etiketi yazdırma programı. Xprinter XP-480B (ve diğer TSPL etiket yazıcıları) ile 60 x 40 mm etikete
"DSN TEKNOLOJİ" başlıklı, ürün adı, fiyat ve Code128 barkodlu etiket basar.

## Kurulum (Windows 10/11)

**Başlat → PowerShell** açın, şu satırı yapıştırıp Enter'a basın:

```powershell
irm https://raw.githubusercontent.com/alangpt2/dsn-etiket/main/kur.ps1 | iex
```

Masaüstüne **DSN Etiket** simgesi gelir. Yönetici yetkisi gerekmez. Komutu tekrar çalıştırmak programı günceller,
kayıtlara dokunmaz. Program açılışta yeni sürüm varsa kendini günceller.

Kayıtlar ve ayarlar: `%LOCALAPPDATA%\DSN Etiket\veri.json` (bir önceki hali `veri.json.yedek`).

## Kullanım

1. Yazıcıyı USB ile takın, açın. Program etiket yazıcısını kendisi bulur; bulamazsa **Ayarlar → Yazıcı**'dan seçin.
2. Ürün adını ve fiyatı yazın → **Kaydet ve Yazdır** (Enter). Kod otomatik verilir: UV001, UV002…
3. Sağdaki listeden eski etiketleri tekrar basabilir, fiyatı değiştirip yeniden basabilirsiniz.
   Arama kutusuna barkod okutunca o ürün bulunur.

## Etiket düzgün çıkmazsa (Ayarlar)

| Sorun | Çözüm |
|---|---|
| Etiket iki etikete bölünüyor / kayıyor | **Kağıdı tanıt (kalibrasyon)** butonuna basın. Etiket ölçüsünün 60 x 40, boşluğun 2 mm olduğunu kontrol edin. |
| Etiket baş aşağı çıkıyor | **Etiketi 180° çevir** |
| Etiket tamamen siyah çıkıyor | **Renkleri ters çevir** |
| Yazı bir yana kaymış | **Sağa / Aşağı kaydır (mm)** — eksi değer de olur |
| Soluk basıyor | **Koyuluk**'u artırın (8 → 10-12) |
| Hiç basmıyor | Yöntemi **Windows sürücüsü üzerinden** yapıp tekrar deneyin |

Önce **Test etiketi bas** ile kenar çerçevesine bakın: çerçeve etiketin kenarlarına oturmalı.
