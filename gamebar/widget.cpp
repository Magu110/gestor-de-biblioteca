// Save Room: widget de la Xbox Game Bar (Win + G) con la musica que suena en Save Room (22/12).
//
// Es una app UWP minima en C++/WinRT, sin XAML compilado: la interfaz se arma en codigo. Cada segundo le pregunta
// al servidor de Save Room (http://127.0.0.1:47820/widget/estado) que suena, y los botones dejan ordenes en
// /widget/control. La Game Bar se dibuja encima de cualquier juego, tambien en pantalla completa exclusiva: por eso
// existe este widget ademas del overlay de Ctrl + Alt + M.
//
// Se arma con armar.ps1 (no hace falta Visual Studio entero: alcanza con las Build Tools de C++ y el SDK de Windows).

#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.ApplicationModel.Activation.h>
#include <winrt/Windows.Data.Json.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Windows.UI.h>
#include <winrt/Windows.UI.Core.h>
#include <winrt/Windows.UI.Text.h>
#include <winrt/Windows.UI.Xaml.h>
#include <winrt/Windows.UI.Xaml.Controls.h>
#include <winrt/Windows.UI.Xaml.Controls.Primitives.h>
#include <winrt/Windows.UI.Xaml.Input.h>
#include <winrt/Windows.UI.Xaml.Media.h>
#include <winrt/Windows.UI.Xaml.Media.Imaging.h>
#include <winrt/Windows.UI.Xaml.Shapes.h>
#include <winrt/Windows.UI.Input.h>
#include <winrt/Windows.Web.Http.h>
#include <winrt/Windows.Web.Http.Filters.h>
#include <winrt/Windows.Web.Http.Headers.h>
#include <winrt/Microsoft.Gaming.XboxGameBar.h>
#include <cmath>
#include <algorithm>
#include <chrono>
#include <functional>
#include <fstream>
#include <winrt/Windows.Storage.h>

using namespace winrt;
using namespace Windows::Foundation;
using namespace Windows::ApplicationModel::Activation;
using namespace Windows::Data::Json;
using namespace Windows::UI;
using namespace Windows::UI::Xaml;
using namespace Windows::UI::Xaml::Controls;
using namespace Windows::UI::Xaml::Media;
using namespace Windows::Web::Http;
using namespace Microsoft::Gaming::XboxGameBar;

static const wchar_t* BASE = L"http://127.0.0.1:47820";

// un registro chiquito en la carpeta propia del paquete (LocalState\registro.txt), para saber que paso si no arranca
static void Anotar(std::wstring const& t)
{
    try {
        std::wofstream f(std::wstring(Windows::Storage::ApplicationData::Current().LocalFolder().Path()) + L"\\registro.txt", std::ios::app);
        f << t << L"\n";
    }
    catch (...) {}
}

static Color Tinta(uint8_t r, uint8_t g, uint8_t b, uint8_t a = 255) { return ColorHelper::FromArgb(a, r, g, b); }
static SolidColorBrush Pincel(uint8_t r, uint8_t g, uint8_t b, uint8_t a = 255) { return SolidColorBrush(Tinta(r, g, b, a)); }
static const Color VERDE = { 255, 62, 230, 168 };
static const wchar_t* ICONOS = L"Segoe Fluent Icons, Segoe MDL2 Assets";
// glifos de Segoe Fluent Icons (los mismos codigos que en MDL2, para Windows 10)
static const wchar_t* G_PLAY = L"\uE768";
static const wchar_t* G_PAUSA = L"\uE769";
static const wchar_t* G_ANT = L"\uE892";
static const wchar_t* G_SIG = L"\uE893";
static const wchar_t* G_VOL = L"\uE767";
static const wchar_t* G_MUDO = L"\uE74F";

static FontIcon Glifo(const wchar_t* g, double tam)
{
    FontIcon i;
    i.FontFamily(FontFamily(ICONOS));
    i.Glyph(g);
    i.FontSize(tam);
    return i;
}

// un boton redondo con su propio color al pasar y al apretar (estilo liviano: se pisan los recursos de la plantilla)
static Button Boton(const wchar_t* glifo, hstring ayuda, double tam, bool principal)
{
    Button b;
    b.Content(Glifo(glifo, principal ? 18 : 15));
    b.Width(tam); b.Height(tam);
    b.Padding(ThicknessHelper::FromUniformLength(0));
    b.CornerRadius(CornerRadiusHelper::FromUniformRadius(tam / 2));
    b.BorderThickness(ThicknessHelper::FromUniformLength(0));
    auto r = b.Resources();
    auto poner = [&](const wchar_t* k, SolidColorBrush const& p) { r.Insert(box_value(k), p); };
    if (principal) {
        b.Background(SolidColorBrush(VERDE));
        b.Foreground(Pincel(6, 26, 20));
        poner(L"ButtonBackgroundPointerOver", Pincel(110, 245, 196));
        poner(L"ButtonBackgroundPressed", Pincel(40, 190, 140));
        poner(L"ButtonForegroundPointerOver", Pincel(6, 26, 20));
        poner(L"ButtonForegroundPressed", Pincel(6, 26, 20));
    }
    else {
        b.Background(Pincel(255, 255, 255, 0));
        b.Foreground(Pincel(226, 233, 250));
        poner(L"ButtonBackgroundPointerOver", Pincel(255, 255, 255, 26));
        poner(L"ButtonBackgroundPressed", Pincel(255, 255, 255, 14));
        poner(L"ButtonForegroundPointerOver", Pincel(255, 255, 255));
        poner(L"ButtonForegroundPressed", Pincel(200, 210, 235));
    }
    poner(L"ButtonBackgroundDisabled", Pincel(255, 255, 255, principal ? 30 : 0));
    poner(L"ButtonForegroundDisabled", Pincel(255, 255, 255, 70));
    poner(L"ButtonBorderBrushPointerOver", Pincel(0, 0, 0, 0));
    poner(L"ButtonBorderBrushPressed", Pincel(0, 0, 0, 0));
    b.UseSystemFocusVisuals(false);   // sin el aro blanco: el widget se usa con el mouse o el mando
    ToolTipService::SetToolTip(b, box_value(ayuda));
    return b;
}

// una barra propia (la del tema y la del volumen): pista fina, relleno verde y una bolita que aparece al pasar.
// Se toca para saltar o se arrastra; avisa con (valor 0..1, termino)
struct Barra
{
    Grid g{ nullptr };
    Border pista{ nullptr }, lleno{ nullptr };
    Shapes::Ellipse bola{ nullptr };
    double valor = 0;
    bool arrastrando = false, encima = false;
    std::function<void(double, bool)> alCambiar;

    Grid Armar()
    {
        g = Grid(); pista = Border(); lleno = Border(); bola = Shapes::Ellipse();
        g.Height(22);
        g.Background(Pincel(0, 0, 0, 0));   // transparente pero tocable
        pista.Height(4); pista.CornerRadius(CornerRadiusHelper::FromUniformRadius(2));
        pista.Background(Pincel(255, 255, 255, 38)); pista.VerticalAlignment(VerticalAlignment::Center);
        lleno.Height(4); lleno.CornerRadius(CornerRadiusHelper::FromUniformRadius(2));
        lleno.Background(SolidColorBrush(VERDE)); lleno.VerticalAlignment(VerticalAlignment::Center);
        lleno.HorizontalAlignment(HorizontalAlignment::Left);
        bola.Width(12); bola.Height(12); bola.Fill(Pincel(255, 255, 255));
        bola.HorizontalAlignment(HorizontalAlignment::Left); bola.VerticalAlignment(VerticalAlignment::Center);
        bola.Opacity(0);
        g.Children().Append(pista); g.Children().Append(lleno); g.Children().Append(bola);
        g.SizeChanged([this](auto&&, auto&&) { Dibujar(); });
        g.PointerEntered([this](auto&&, auto&&) { encima = true; Dibujar(); });
        g.PointerExited([this](auto&&, auto&&) { encima = false; Dibujar(); });
        g.PointerPressed([this](auto&&, Windows::UI::Xaml::Input::PointerRoutedEventArgs const& e) {
            if (!g.IsHitTestVisible()) return;
            g.CapturePointer(e.Pointer()); arrastrando = true; Desde(e, false); e.Handled(true);
        });
        g.PointerMoved([this](auto&&, Windows::UI::Xaml::Input::PointerRoutedEventArgs const& e) { if (arrastrando) Desde(e, false); });
        g.PointerReleased([this](auto&&, Windows::UI::Xaml::Input::PointerRoutedEventArgs const& e) {
            if (!arrastrando) return;
            arrastrando = false; Desde(e, true); g.ReleasePointerCapture(e.Pointer());
        });
        g.PointerCaptureLost([this](auto&&, auto&&) { if (arrastrando) { arrastrando = false; if (alCambiar) alCambiar(valor, true); Dibujar(); } });
        return g;
    }
    void Desde(Windows::UI::Xaml::Input::PointerRoutedEventArgs const& e, bool fin)
    {
        double w = g.ActualWidth();
        if (w <= 0) return;
        valor = std::clamp(static_cast<double>(e.GetCurrentPoint(g).Position().X) / w, 0.0, 1.0);
        Dibujar();
        if (alCambiar) alCambiar(valor, fin);
    }
    void Poner(double v) { if (!arrastrando) { valor = std::clamp(v, 0.0, 1.0); Dibujar(); } }
    void Habilitar(bool si) { g.IsHitTestVisible(si); g.Opacity(si ? 1 : 0.45); }
    void Dibujar()
    {
        double w = g.ActualWidth();
        lleno.Width(std::max(0.0, valor * w));
        double b = arrastrando ? 14 : 12;
        bola.Width(b); bola.Height(b);
        bola.Margin(ThicknessHelper::FromLengths(std::clamp(valor * w - b / 2, 0.0, std::max(0.0, w - b)), 0, 0, 0));
        bola.Opacity(encima || arrastrando ? 1 : 0);
        pista.Height(encima || arrastrando ? 6 : 4); lleno.Height(encima || arrastrando ? 6 : 4);
    }
};

static hstring Minutos(double s)
{
    if (!(s >= 0) || s > 360000) s = 0;
    int t = static_cast<int>(s), h = t / 3600, m = (t / 60) % 60, x = t % 60;
    wchar_t b[24];
    if (h) swprintf_s(b, L"%d:%02d:%02d", h, m, x); else swprintf_s(b, L"%d:%02d", m, x);
    return b;
}

struct Musica
{
    using Reloj = std::chrono::steady_clock;
    HttpClient http{ nullptr };
    // los controles nacen en Armar(), ya en el hilo de la ventana del widget: si nacen con la App quedan atados a otro
    // hilo y la Game Bar muestra "Algo no esta funcionando bien" (RPC_E_WRONG_THREAD)
    Grid raiz{ nullptr }, cuerpo{ nullptr };
    Image fondo{ nullptr }, tapa{ nullptr }, logo{ nullptr };
    Border marco{ nullptr };
    StackPanel cabeza{ nullptr }, volGrupo{ nullptr };
    TextBlock tema{ nullptr }, quien{ nullptr }, desde{ nullptr }, va{ nullptr }, dura{ nullptr };
    Button ant{ nullptr }, play{ nullptr }, sig{ nullptr }, mudo{ nullptr };
    Barra tiempo, volumen;
    DispatcherTimer reloj{ nullptr };
    hstring ultimaTapa;
    bool pidiendo = false, pausado = true, hayTema = false;
    double pos = 0, largo = 0, vol = 70, volAntes = 70;
    Reloj::time_point posDesde = Reloj::now(), quietoPos = Reloj::now(), quietoVol = Reloj::now(), quietoPlay = Reloj::now();
    int vueltas = 0;

    TextBlock Texto(double tam, Brush const& color)
    {
        TextBlock t; t.FontSize(tam); t.Foreground(color);
        t.TextTrimming(TextTrimming::CharacterEllipsis); t.TextWrapping(TextWrapping::NoWrap);
        return t;
    }

    UIElement Armar()
    {
        Filters::HttpBaseProtocolFilter f;
        f.CacheControl().ReadBehavior(Filters::HttpCacheReadBehavior::NoCache);
        http = HttpClient(f);
        http.DefaultRequestHeaders().Append(L"X-Save-Room-Widget", L"1");

        // fondo: la tapa grande y oscurecida, con un degradé encima
        raiz = Grid();
        raiz.Background(Pincel(11, 17, 36));
        fondo = Image(); fondo.Stretch(Stretch::UniformToFill); fondo.Opacity(0.5);
        fondo.HorizontalAlignment(HorizontalAlignment::Center); fondo.VerticalAlignment(VerticalAlignment::Center);
        raiz.Children().Append(fondo);
        Border velo;
        LinearGradientBrush d; d.StartPoint({ 0, 0 }); d.EndPoint({ 1, 1 });
        GradientStop a; a.Color(Tinta(9, 14, 32, 238)); a.Offset(0);
        GradientStop m; m.Color(Tinta(11, 18, 40, 205)); m.Offset(0.55);
        GradientStop z; z.Color(Tinta(14, 28, 44, 175)); z.Offset(1);
        d.GradientStops().Append(a); d.GradientStops().Append(m); d.GradientStops().Append(z);
        velo.Background(d);
        raiz.Children().Append(velo);

        cuerpo = Grid();
        cuerpo.Padding(ThicknessHelper::FromLengths(14, 12, 16, 10));
        ColumnDefinition c0; c0.Width(GridLengthHelper::Auto());
        ColumnDefinition c1; c1.Width(GridLengthHelper::FromValueAndType(1, GridUnitType::Star));
        cuerpo.ColumnDefinitions().Append(c0); cuerpo.ColumnDefinitions().Append(c1);
        cuerpo.ColumnSpacing(14);
        raiz.Children().Append(cuerpo);

        // la tapa; sin tapa, el logo de Save Room
        marco = Border();
        marco.CornerRadius(CornerRadiusHelper::FromUniformRadius(12));
        marco.VerticalAlignment(VerticalAlignment::Center);
        LinearGradientBrush mf; mf.StartPoint({ 0, 0 }); mf.EndPoint({ 1, 1 });
        GradientStop m1; m1.Color(Tinta(36, 52, 98)); m1.Offset(0);
        GradientStop m2; m2.Color(Tinta(18, 26, 52)); m2.Offset(1);
        mf.GradientStops().Append(m1); mf.GradientStops().Append(m2);
        marco.Background(mf);
        marco.BorderBrush(Pincel(255, 255, 255, 30)); marco.BorderThickness(ThicknessHelper::FromUniformLength(1));
        Grid dentro;
        logo = Image(); logo.Source(Imaging::BitmapImage(Uri(L"ms-appx:///Assets/Square150x150Logo.png")));
        logo.Margin(ThicknessHelper::FromUniformLength(16)); logo.Opacity(0.9);
        tapa = Image(); tapa.Stretch(Stretch::UniformToFill);
        dentro.Children().Append(logo); dentro.Children().Append(tapa);
        marco.Child(dentro);
        cuerpo.Children().Append(marco);

        Grid der;
        Grid::SetColumn(der, 1);
        der.VerticalAlignment(VerticalAlignment::Center);
        RowDefinition r0; r0.Height(GridLengthHelper::Auto());
        RowDefinition r1; r1.Height(GridLengthHelper::Auto());
        RowDefinition r2; r2.Height(GridLengthHelper::Auto());
        der.RowDefinitions().Append(r0); der.RowDefinitions().Append(r1); der.RowDefinitions().Append(r2);
        cuerpo.Children().Append(der);

        // fila 0: de donde viene (Tu musica, YouTube, Spotify), el tema y el artista
        StackPanel textos; textos.Spacing(1);
        cabeza = StackPanel(); cabeza.Orientation(Orientation::Horizontal); cabeza.Spacing(6);
        Shapes::Ellipse punto; punto.Width(6); punto.Height(6); punto.Fill(SolidColorBrush(VERDE)); punto.VerticalAlignment(VerticalAlignment::Center);
        desde = Texto(11, SolidColorBrush(VERDE)); desde.CharacterSpacing(80); desde.FontWeight(Windows::UI::Text::FontWeights::SemiBold());
        cabeza.Children().Append(punto); cabeza.Children().Append(desde);
        tema = Texto(18, Pincel(244, 247, 255)); tema.FontWeight(Windows::UI::Text::FontWeights::SemiBold());
        quien = Texto(13, Pincel(168, 184, 220));
        textos.Children().Append(cabeza); textos.Children().Append(tema); textos.Children().Append(quien);
        der.Children().Append(textos);

        // fila 1: el tiempo, tocable
        Grid filaT; Grid::SetRow(filaT, 1); filaT.Margin(ThicknessHelper::FromLengths(0, 4, 0, 0)); filaT.ColumnSpacing(8);
        ColumnDefinition t0; t0.Width(GridLengthHelper::Auto());
        ColumnDefinition t1; t1.Width(GridLengthHelper::FromValueAndType(1, GridUnitType::Star));
        ColumnDefinition t2; t2.Width(GridLengthHelper::Auto());
        filaT.ColumnDefinitions().Append(t0); filaT.ColumnDefinitions().Append(t1); filaT.ColumnDefinitions().Append(t2);
        va = Texto(11, Pincel(168, 184, 220)); va.VerticalAlignment(VerticalAlignment::Center); va.MinWidth(30);
        dura = Texto(11, Pincel(168, 184, 220)); dura.VerticalAlignment(VerticalAlignment::Center); dura.MinWidth(30);
        dura.TextAlignment(TextAlignment::Right);
        auto barraT = tiempo.Armar(); Grid::SetColumn(barraT, 1);
        Grid::SetColumn(dura, 2);
        filaT.Children().Append(va); filaT.Children().Append(barraT); filaT.Children().Append(dura);
        tiempo.alCambiar = [this](double v, bool fin) {
            quietoPos = Reloj::now() + std::chrono::milliseconds(1800);
            va.Text(Minutos(v * largo));
            if (fin && largo > 0) { pos = v * largo; posDesde = Reloj::now(); Mandar(L"ir", pos); }
        };
        der.Children().Append(filaT);

        // fila 2: anterior, play, siguiente y el volumen
        Grid filaB; Grid::SetRow(filaB, 2); filaB.Margin(ThicknessHelper::FromLengths(-6, 0, 0, 0));
        ColumnDefinition b0; b0.Width(GridLengthHelper::Auto());
        ColumnDefinition b1; b1.Width(GridLengthHelper::FromValueAndType(1, GridUnitType::Star));
        filaB.ColumnDefinitions().Append(b0); filaB.ColumnDefinitions().Append(b1);
        StackPanel botones; botones.Orientation(Orientation::Horizontal); botones.Spacing(4);
        ant = Boton(G_ANT, L"Anterior", 36, false);
        play = Boton(G_PLAY, L"Pausa o seguir", 42, true);
        sig = Boton(G_SIG, L"Siguiente", 36, false);
        ant.Click([this](auto&&, auto&&) { Mandar(L"ant"); Pronto(); });
        sig.Click([this](auto&&, auto&&) { Mandar(L"sig"); Pronto(); });
        play.Click([this](auto&&, auto&&) {
            // se ve en el momento; la confirmacion llega con la proxima pregunta
            if (hayTema) { pausado = !pausado; posDesde = Reloj::now(); IconoPlay(); quietoPlay = Reloj::now() + std::chrono::milliseconds(1500); }
            Mandar(L"play"); Pronto();
        });
        botones.Children().Append(ant); botones.Children().Append(play); botones.Children().Append(sig);
        botones.VerticalAlignment(VerticalAlignment::Center);
        filaB.Children().Append(botones);

        volGrupo = StackPanel(); volGrupo.Orientation(Orientation::Horizontal); volGrupo.Spacing(4);
        volGrupo.HorizontalAlignment(HorizontalAlignment::Right); volGrupo.VerticalAlignment(VerticalAlignment::Center);
        Grid::SetColumn(volGrupo, 1);
        mudo = Boton(G_VOL, L"Silenciar", 32, false);
        mudo.Click([this](auto&&, auto&&) {
            double nuevo = vol > 0 ? 0 : (volAntes > 0 ? volAntes : 60);
            if (vol > 0) volAntes = vol;
            vol = nuevo; volumen.Poner(vol / 100); IconoVol();
            quietoVol = Reloj::now() + std::chrono::milliseconds(1500);
            Mandar(L"volumen", vol);
        });
        auto barraV = volumen.Armar(); barraV.Width(88); barraV.VerticalAlignment(VerticalAlignment::Center);
        volumen.alCambiar = [this](double v, bool fin) {
            quietoVol = Reloj::now() + std::chrono::milliseconds(1500);
            double nuevo = std::round(v * 100);
            if (fin || std::abs(nuevo - vol) >= 3) { vol = nuevo; IconoVol(); Mandar(L"volumen", vol); }
        };
        volGrupo.Children().Append(mudo); volGrupo.Children().Append(barraV);
        filaB.Children().Append(volGrupo);
        der.Children().Append(filaB);

        raiz.SizeChanged([this](auto&&, SizeChangedEventArgs const& e) { Acomodar(e.NewSize().Width, e.NewSize().Height); });

        Mostrar(L"Buscando Save Room…", L"", false);
        desde.Text(L"SAVE ROOM");
        // cada 250 ms avanza el tiempo; cada 500 ms le pregunta al servidor
        reloj = DispatcherTimer();
        reloj.Interval(std::chrono::milliseconds(250));
        reloj.Tick([this](auto&&, auto&&) { Avanzar(); if (++vueltas % 2 == 0) Preguntar(); });
        reloj.Start();
        Preguntar();
        return raiz;
    }

    // se adapta al tamaño de la ventana del widget
    void Acomodar(double w, double h)
    {
        double lado = std::clamp(h - 24, 56.0, 210.0);
        marco.Width(lado); marco.Height(lado);
        marco.Visibility(w >= 330 ? Visibility::Visible : Visibility::Collapsed);
        cuerpo.ColumnSpacing(w >= 330 ? 14 : 0);
        volGrupo.Visibility(w >= 420 ? Visibility::Visible : Visibility::Collapsed);
        va.Visibility(w >= 360 ? Visibility::Visible : Visibility::Collapsed);
        dura.Visibility(w >= 360 ? Visibility::Visible : Visibility::Collapsed);
        cabeza.Visibility(h >= 118 ? Visibility::Visible : Visibility::Collapsed);
        tema.FontSize(h >= 170 ? 22 : h >= 130 ? 18 : 16);
        quien.FontSize(h >= 170 ? 14 : 13);
    }

    void IconoPlay() { play.Content(Glifo(pausado ? G_PLAY : G_PAUSA, 18)); }
    void IconoVol() { mudo.Content(Glifo(vol > 0 ? G_VOL : G_MUDO, 15)); }

    void Avanzar()
    {
        if (!hayTema || largo <= 0) return;
        double ahora = pos + (pausado ? 0 : std::chrono::duration<double>(Reloj::now() - posDesde).count());
        ahora = std::min(ahora, largo);
        if (!tiempo.arrastrando && Reloj::now() > quietoPos) { tiempo.Poner(ahora / largo); va.Text(Minutos(ahora)); }
    }

    // despues de un boton se pregunta enseguida, sin esperar la vuelta
    fire_and_forget Pronto()
    {
        auto vivo = this;
        co_await resume_after(std::chrono::milliseconds(220));
        co_await resume_foreground(vivo->raiz.Dispatcher());
        vivo->Preguntar();
    }

    void Mostrar(hstring t, hstring q, bool controles)
    {
        tema.Text(t); quien.Text(q);
        for (auto b : { ant, play, sig }) b.IsEnabled(controles);
        tiempo.Habilitar(controles); volGrupo.Opacity(controles ? 1 : 0.5); mudo.IsEnabled(controles); volumen.Habilitar(controles);
    }

    void SinTema(hstring t, hstring q, bool playSi)
    {
        hayTema = false; Mostrar(t, q, false); play.IsEnabled(playSi);
        pausado = true; IconoPlay();
        tiempo.Poner(0); va.Text(L""); dura.Text(L"");
        desde.Text(L"SAVE ROOM");
    }

    fire_and_forget Mandar(hstring que, double v = -1)
    {
        auto vivo = this;
        JsonObject o;
        o.Insert(L"que", JsonValue::CreateStringValue(que));
        if (v >= 0) o.Insert(L"v", JsonValue::CreateNumberValue(std::round(v)));
        try {
            HttpStringContent cuerpo(o.Stringify(), Windows::Storage::Streams::UnicodeEncoding::Utf8, L"application/json");
            co_await vivo->http.PostAsync(Uri(hstring(BASE) + L"/widget/control"), cuerpo);
        }
        catch (...) {}
    }

    fire_and_forget Preguntar()
    {
        if (pidiendo) co_return;
        pidiendo = true;
        auto vivo = this;
        try {
            auto r = co_await vivo->http.GetAsync(Uri(hstring(BASE) + L"/widget/estado"));
            auto txt = co_await r.Content().ReadAsStringAsync();
            vivo->Pintar(JsonObject::Parse(txt));
        }
        catch (...) {
            vivo->SinTema(L"Save Room no está abierto", L"Abrilo y la música aparece acá.", false);
            vivo->tapa.Source(nullptr); vivo->fondo.Source(nullptr); vivo->ultimaTapa = L"";
        }
        vivo->pidiendo = false;
    }

    void Pintar(JsonObject const& d)
    {
        if (!d.GetNamedBoolean(L"viva", false)) { SinTema(L"Save Room no está abierto", L"Abrilo y la música aparece acá.", false); return; }
        auto ev = d.GetNamedValue(L"estado", JsonValue::CreateNullValue());
        if (ev.ValueType() != JsonValueType::Object) { SinTema(L"No suena nada", L"Tocá play para tu música de fondo.", true); return; }
        auto e = ev.GetObject();
        hayTema = true;
        Mostrar(e.GetNamedString(L"tema", L""), e.GetNamedString(L"quien", L""), true);
        hstring de = e.GetNamedString(L"desde", L"");
        std::wstring mayus(de.c_str());
        for (auto& c : mayus) {   // towupper no conoce los acentos
            static const std::wstring min = L"áéíóúüñ", may = L"ÁÉÍÓÚÜÑ";
            auto k = min.find(c);
            c = k != std::wstring::npos ? may[k] : towupper(c);
        }
        desde.Text(mayus);
        auto ahora = Reloj::now();
        if (ahora > quietoPlay) { pausado = e.GetNamedBoolean(L"pausado", true); IconoPlay(); }
        largo = e.GetNamedNumber(L"dura", 0);
        if (!tiempo.arrastrando && ahora > quietoPos) {
            pos = e.GetNamedNumber(L"pos", 0) + (pausado ? 0 : e.GetNamedNumber(L"edad", 0));
            posDesde = ahora;
        }
        dura.Text(largo > 0 ? Minutos(largo) : L"");
        tiempo.Habilitar(largo > 0);
        Avanzar();
        if (!volumen.arrastrando && ahora > quietoVol) { vol = e.GetNamedNumber(L"volumen", 70); volumen.Poner(vol / 100); IconoVol(); }
        // la tapa: la de Spotify o YouTube viene de internet; la de tu musica la da el servidor
        hstring web = e.GetNamedValue(L"tapa_web").ValueType() == JsonValueType::String ? e.GetNamedString(L"tapa_web") : hstring();
        hstring clave = web.empty() ? e.GetNamedString(L"tema", L"") + e.GetNamedString(L"quien", L"") : web;
        if (clave != ultimaTapa) { ultimaTapa = clave; PonerTapa(web, e.GetNamedBoolean(L"tapa_local", false)); }
    }

    // las miniaturas de YouTube traen franjas negras arriba y abajo: se agrandan un poco para que no se vean
    void Imagen(ImageSource const& s, bool franjas = false)
    {
        tapa.Source(s); fondo.Source(s); logo.Opacity(s ? 0 : 0.9);
        ScaleTransform z; z.ScaleX(franjas ? 1.34 : 1); z.ScaleY(franjas ? 1.34 : 1);
        tapa.RenderTransformOrigin({ 0.5, 0.5 }); tapa.RenderTransform(z);
    }

    fire_and_forget PonerTapa(hstring web, bool hayLocal)
    {
        auto vivo = this;
        if (!web.empty()) {
            std::wstring w(web.c_str());
            vivo->Imagen(Imaging::BitmapImage(Uri(web)), w.find(L"ytimg.com") != std::wstring::npos && w.find(L"maxresdefault") == std::wstring::npos);
            co_return;
        }
        if (!hayLocal) { vivo->Imagen(nullptr); co_return; }
        try {
            auto r = co_await vivo->http.GetAsync(Uri(hstring(BASE) + L"/widget/tapa"));
            if (!r.IsSuccessStatusCode()) { vivo->Imagen(nullptr); co_return; }
            auto buf = co_await r.Content().ReadAsBufferAsync();
            Windows::Storage::Streams::InMemoryRandomAccessStream s;
            co_await s.WriteAsync(buf);
            s.Seek(0);
            Imaging::BitmapImage img;
            co_await img.SetSourceAsync(s);
            vivo->Imagen(img);
        }
        catch (...) {}
    }
};

struct App : ApplicationT<App>
{
    XboxGameBarWidget widget{ nullptr };
    Musica musica;

    void Mostrar(XboxGameBarWidgetActivatedEventArgs const& args)
    {
        Frame marco;
        marco.Content(musica.Armar());
        Window::Current().Content(marco);
        if (args) widget = XboxGameBarWidget(args, Window::Current().CoreWindow(), marco);
        Window::Current().Activate();
    }

    void OnActivated(IActivatedEventArgs const& e)
    {
        try {
            Anotar(L"activado, tipo " + std::to_wstring(static_cast<int>(e.Kind())));
            if (e.Kind() != ActivationKind::Protocol) return;
            auto p = e.as<IProtocolActivatedEventArgs>();
            Anotar(L"protocolo " + std::wstring(p.Uri().AbsoluteUri()));
            if (p.Uri().SchemeName() != L"ms-gamebarwidget") return;
            auto w = e.try_as<XboxGameBarWidgetActivatedEventArgs>();
            Anotar(w ? (w.IsLaunchActivation() ? L"widget: primera vez" : L"widget: otra vez") : L"no es de la Game Bar");
            if (w && w.IsLaunchActivation()) Mostrar(w);
            else Window::Current().Activate();
            Anotar(L"listo");
        }
        catch (hresult_error const& x) { Anotar(L"error " + std::to_wstring(x.code()) + L" " + std::wstring(x.message())); throw; }
    }

    void OnLaunched(LaunchActivatedEventArgs const&)
    {
        // abierta desde el menu Inicio (no desde la Game Bar): una explicacion corta y lo que suena igual
        TextBlock t;
        t.Text(L"Este es el widget de Save Room para la Xbox Game Bar. Apretá Win + G y buscalo en el menú de widgets.");
        t.TextWrapping(TextWrapping::Wrap);
        t.Margin(ThicknessHelper::FromUniformLength(24));
        Grid s;
        RowDefinition a; a.Height(GridLengthHelper::Auto());
        RowDefinition b; b.Height(GridLengthHelper::FromValueAndType(1, GridUnitType::Star));
        s.RowDefinitions().Append(a); s.RowDefinitions().Append(b);
        auto m = musica.Armar(); Grid::SetRow(m.as<FrameworkElement>(), 1);
        s.Children().Append(t); s.Children().Append(m);
        Window::Current().Content(s);
        Window::Current().Activate();
    }
};

int __stdcall wWinMain(void*, void*, wchar_t*, int)
{
    Application::Start([](auto&&) { make<App>(); });
    return 0;
}
