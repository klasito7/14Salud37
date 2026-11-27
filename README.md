# 14Salud37

App web (PWA) para llevar en familia los **turnos, remedios, recetas y papeles** de una persona, con avisos en el celular.
Funciona en iPhone, Android y PC. Es independiente de cualquier otra app: usa su propio proyecto de Google y guarda en el aparato solo claves que empiezan con `s37_`.

## Cómo funciona

- **Los datos no están en este repo.** Se guardan en una carpeta de Google Drive (`14Salud37`) del que la crea y se comparten con quien se invite. Sin iniciar sesión con una cuenta invitada no se ve nada.
- **Avisos:** cada turno y cada "encargar remedio" se crea en un calendario de Google compartido. Google Calendar avisa 2 días antes y unas 12 h antes, en todos los celulares invitados.
- **Remedios:** con pastillas por día y cuántas hay, calcula hasta cuándo alcanzan y cuándo encargar (por defecto 7 días antes). "Llegó" suma una caja; "Lo encargué" lo marca para que el otro lo sepa.
- **Papeles:** fotos o PDF de recetas, órdenes, estudios, etc., en `14Salud37/Documentos` en Drive. Las recetas tienen vencimiento y se asocian a un remedio.
- **Hoy le toca:** cada remedio tiene horarios (fijos, cada X horas o cada X días) y las tomas del día se tildan; los dos ven si ya tomó.
- **Agenda con calendario:** turnos, días de encargar, recetas que vencen y crisis.
- **⚡ Crisis ahora:** cronómetro, qué hacer, aviso a los 5 minutos, llamar a emergencias, avisar por WhatsApp y guardar la crisis con su duración.
- **Ficha de guardia, médicos y registro de crisis.**
- Funciona sin conexión: lo que se cargue se sube cuando vuelve internet.

## Puesta en marcha (una sola vez)

1. En <https://console.cloud.google.com> creá un proyecto nuevo, por ejemplo `14Salud37`.
2. **APIs y servicios → Biblioteca:** habilitá **Google Drive API** y **Google Calendar API**.
3. **Google Auth Platform** (o "Pantalla de consentimiento de OAuth"): poné el nombre `14Salud37` y tu mail, y elegí público **Externo**.
4. **Público → Usuarios de prueba:** agregá tu mail y el de cada persona que vaya a usarla.
5. **Clientes → Crear cliente → Aplicación web.** En **Orígenes de JavaScript autorizados** poné `https://klasito7.github.io` y en **URIs de redireccionamiento autorizados** `https://klasito7.github.io/14Salud37/` (lo usa el iPhone con la app agregada a inicio). Creá el cliente y copiá el **ID de cliente**.
6. Pegá ese ID en `js/config.js` (`CLIENT_ID`).
7. Abrí <https://klasito7.github.io/14Salud37/>, tocá **Entrar con Google** y luego **Crear el espacio**.
8. En **Más → Ajustes → Invitar**, poné el mail de la otra persona y mandale el link por WhatsApp.

Al entrar, Google va a mostrar "Google no verificó esta app" (es normal en una app personal): **Avanzado → Ir a 14Salud37**, y marcá todos los permisos.

## En el iPhone

- Abrir el link en **Safari** → Compartir → **Agregar a pantalla de inicio**.
- Instalar la app **Google Calendar**, entrar con el mismo mail y dejarle las notificaciones activadas.
- La sesión de Google dura 1 hora: si arriba aparece **Reconectar**, tocarlo (no pide nada de nuevo).
