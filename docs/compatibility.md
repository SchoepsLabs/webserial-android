# What works with UplinkArke?

[Try the Android beta](https://github.com/SchoepsLabs/UplinkArke/releases/tag/v1.9-beta.2) · [Report a result](https://github.com/SchoepsLabs/UplinkArke/issues/new?title=%5B1.9+beta%5D+&body=%2A%2AApp+version%2A%2A+1.9-beta.2%0A%2A%2APhone%2C+Android+and+WebView+versions%2A%2A%0A%2A%2AWebsite+and+hardware+model%2A%2A%0A%2A%2AUSB+adapter+and+VID%3APID%2A%2A%0A%2A%2AWhat+did+you+try%3F%2A%2A%0A%2A%2AWhat+happened%3F%2A%2A+Include+the+exact+error%2C+if+any.%0A%2A%2ADid+the+same+setup+work+on+v1.8%3F%2A%2A%0A%2A%2AExperimental+workers+on+or+off%3F%2A%2A%0A%0AOptional%3A+paste+the+preview+from+USB+diagnostics+after+checking+it+for+private+information.+Leave+out+serial+numbers%2C+private+URLs%2C+raw+data+and+configuration+files.%0A)

A successful USB check means Android could open the device and read its descriptors. It does not establish that your web app can exchange serial data.

| Website or workflow | Device | Evidence | 1.9 beta |
| --- | --- | --- | --- |
| Betaflight Configurator | STM32F411, 0483:5740 | Previously tested on Pixel 8 Pro, Android 16. [Details](../README.md#verified-on-hardware) | Retest connection and live data |
| ESC Configurator | STM32F411 passthrough | Previously connected on Android 16 | Retest detection |
| NeonPlug | DM-32UV, CH340 1A86:7523 | [Reader failed on v1.8](https://github.com/SchoepsLabs/UplinkArke/issues/1) | Automated stream test passes. Hardware pending |
| NeonPlug | Prolific 067B:2303 | Same v1.8 report | Dedicated driver added. Hardware pending |
| Arduino or ESP32 serial console | CH340, CP210x or FTDI | No confirmed results here | Looking for testers |

## Five-minute test

1. Install **UplinkArke Beta** alongside stable. Choose the beta when Android asks which app to use. New installations start with separate sites and grants. Beta 1 users can update in place.
2. Open a trusted HTTPS site, enable USB for that site and choose your adapter. Leave experimental workers off initially.
3. Try a read-only operation such as viewing board information or receiving serial text. Disconnect and reconnect. Avoid firmware updates and configuration writes during this test.
4. Open **USB diagnostics → Check USB and preview report**. The check requests no new permission. If permission is missing, pick the adapter in the web app first. Copy the preview only if you want to share it.
5. [Report your result](https://github.com/SchoepsLabs/UplinkArke/issues/new?title=%5B1.9+beta%5D+&body=%2A%2AApp+version%2A%2A+1.9-beta.2%0A%2A%2APhone%2C+Android+and+WebView+versions%2A%2A%0A%2A%2AWebsite+and+hardware+model%2A%2A%0A%2A%2AUSB+adapter+and+VID%3APID%2A%2A%0A%2A%2AWhat+did+you+try%3F%2A%2A%0A%2A%2AWhat+happened%3F%2A%2A+Include+the+exact+error%2C+if+any.%0A%2A%2ADid+the+same+setup+work+on+v1.8%3F%2A%2A%0A%2A%2AExperimental+workers+on+or+off%3F%2A%2A%0A%0AOptional%3A+paste+the+preview+from+USB+diagnostics+after+checking+it+for+private+information.+Leave+out+serial+numbers%2C+private+URLs%2C+raw+data+and+configuration+files.%0A). Include successes. We track each combination of site, adapter, phone and app version separately.

If the web app uses dedicated workers, try the experimental switch in USB diagnostics and fully restart the app. It applies to USB-enabled sites. Choose the device on the page first. The relay is for same-origin HTTPS workers, cannot display a device picker and may conflict with site content policies or relative paths. Turn it off and restart if a site stops loading.
