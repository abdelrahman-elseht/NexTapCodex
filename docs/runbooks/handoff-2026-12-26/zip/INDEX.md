# Handover pack

Parent: [handoff](../INDEX.md). Published by the owner's choice. It holds every drawing, test screenshots, scripts, the paused landing page and photos of real stands with real cafe names.

Here are four parts, `nextap-handoff.zip.part-00` to `part-03`, about 142 MB joined. Join them outside the repository and check the checksum.

Linux or Mac, from that folder:

```
cat nextap-handoff.zip.part-* > /tmp/nextap-handoff.zip
sha256sum /tmp/nextap-handoff.zip
```

Windows (Command Prompt), from that folder:

```
copy /b nextap-handoff.zip.part-00+nextap-handoff.zip.part-01+nextap-handoff.zip.part-02+nextap-handoff.zip.part-03 %TEMP%\nextap-handoff.zip
certutil -hashfile %TEMP%\nextap-handoff.zip SHA256
```

SHA-256 of the joined zip: `3cfdf713d1d00add894c7eec59f6fe73cdc1318accea6b1facac295feea52544`
