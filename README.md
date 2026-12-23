# Tennisboard 2.1.0 · Windows x64

[Windows sürümleri](https://github.com/yikilanteller/tennisboard/releases)

Windows'ta Rust ve MSVC C++ araçları kuruluysa build.cmd dosyasını çalıştırın. Testler geçerse hedef dosya target\release\tennisboard.exe olur. Hazır derleme varsa GitHub Actions → Tennisboard Windows → başarılı çalıştırma → Tennisboard-Windows-x64 arşivini açın. tennisboard.exe dosyasını çalıştırın. Konsol açık kalmalıdır. Başlangıçta hakem paneli varsayılan tarayıcıda açılır. Açılmazsa konsoldaki Hakem bağlantısını kullanın.

1. **Yeni maç** ile isimleri, turnuvayı, kortu, ilk servisi ve formatı seçin. İki set alan kazanır. Varsayılan format avantajlıdır. İsteğe bağlı No-Ad ve son set yerine 10 puanlık maç tie-break'i kullanılabilir.
2. **Seyirci** sayfasını ikinci ekrana taşıyıp ⛶ ile büyütün. Aynı ağdaki seyirciler http://BILGISAYAR-IP:3030/ adresini açabilir.
   Seyirci ekranındaki **Boyut** çubuğu skoru merkezden ve oranı koruyarak %50–150 arasında ölçekler. **Ekrana sığdır** mevcut alana göre %100 boyuta döner. Daha yüksek değerler kenarları kırpabilir. Tarayıcı boyutu ekran çözünürlüğü ve varsa ekran konumuna göre hatırlar. Aynı bilgileri paylaşan ekranlar aynı ayarı kullanabilir.
3. **Telefon** bölümündeki doğru ağın QR kodunu yalnızca hakemle paylaşın. Bilgisayar ve telefon aynı özel ağda olmalıdır. Güvenlik duvarında yalnızca güvenilen özel ağa izin verin. Yerel HTTP şifresizdir. İnternete port açmayın. Yeniden başlatınca yeni kodu okutun.
4. Servisteki oyuncu yeşil noktayla gösterilir. **Düzelt** servisi değiştirir veya mevcut puanları temizleyip oyun ekler. **Geri al** en son puan, servis veya oyun işlemini set sınırında bile geri getirir. **Düzenle** skoru korur. Yeni maç onaylandığında eski geçmiş silinir.
5. Windows'ta son maç ve en çok 512 işlem %LOCALAPPDATA%\Tennisboard\match.json içinde tutulur. Uygulama kapalıyken yedeklenebilir. Eski Electron uygulamasından veri aktarımı yoktur. Tek maç desteklenir.

## Geliştirme

Rust stable ve Windows MSVC C++ araçlarıyla proje kökünde cargo test ve cargo run --release çalıştırın. Arayüz derleme sırasında EXE içine gömülür. Çalışma anında internet, Node veya Electron gerekmez. Windows dışındaki sistemlerde kayıt çalışma dizinindeki Tennisboard klasöründedir.

Node 18+ ile node tests/panel.cjs komutu örnek sunucu ve DOM kullanarak paneli test eder. Bu adım uygulamayı çalıştırmak için gerekli değildir.

src/score.rs saf kural motorudur. src/main.rs hakem yetkisi, sürüm kontrolü, kayıt ve HTTP erişimini yönetir. web/ sadece görünüm ve komutları içerir. Ekranlar yaklaşık 350 ms aralıklarla durum alır. Sayaçlar sunucu saatine bağlıdır. Ağ kopunca eski komutlar otomatik tekrarlanmaz.

Eski sürümden farklar: projeksiyon tarayıcı sekmesidir. Setler doğrudan elle değiştirilemez. Yanlış puanlar için geri alma kullanılır. Yayın öncesi gerçek çift ekran, telefon, güvenlik duvarı ve yeniden başlatma testi yapın.
