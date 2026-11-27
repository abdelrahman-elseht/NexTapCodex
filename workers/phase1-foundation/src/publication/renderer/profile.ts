type ProfileSection = Record<string, unknown> & {
  kind: string;
  title?: string;
  enabled?: boolean;
  content?: Record<string, unknown>;
};

type ProfileContact = {
  version?: number;
  enabled?: boolean;
  displayName?: string;
  organization?: string;
  primaryPhone?: string;
  showDownloadLink?: boolean;
  fields?: readonly { kind: string; label: string; value: string }[];
};

type ProfileImageRenderer = (mediaId: unknown, alt: unknown, loading?: "eager" | "lazy") => string;
type SafeHref = (value: unknown) => string;
type EscapeHtml = (value: unknown) => string;

const NEXTAP_WORDMARK = "data:image/svg+xml;base64,PHN2ZyBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJub25lIiBvdmVyZmxvdz0idmlzaWJsZSIgc3R5bGU9ImRpc3BsYXk6IGJsb2NrOyIgd2lkdGg9IjExMiIgaGVpZ2h0PSIxMiIgdmlld0JveD0iMCAwIDExMiAxMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGcgaWQ9Ik5leFRhcCBsb2dvIC8gd2hpdGUgYW5kIGdvbGQiIGNsaXAtcGF0aD0idXJsKCNjbGlwMF8wXzUyKSI+CjxwYXRoIGlkPSJWZWN0b3IiIGQ9Ik0yMC4yOTI2IDUuMTg5ODZDMjAuNDQ4OSA1LjAzNDE0IDIwLjY5MjYgNC44NjY4NSAyMC44NTY5IDQuODAyMDJDMjEuMTM3NiA0LjY5MTQ1IDIxLjMyMTcgNC42ODc5OCAyNy4wMjEyIDQuNjg1NjdDMzAuNzM5NCA0LjY4NDUxIDMyLjk3NTkgNC43MDQ3NiAzMy4xMTMgNC43NDEyM0MzMy4yMzIzIDQuNzcyNSAzMy40MjMzIDQuODgzMDYgMzMuNTM2NyA0Ljk4NjY3QzMzLjY2MzUgNS4xMDE4NyAzMy43NjcxIDUuMjY1MTEgMzMuODAzNSA1LjQwNjM2QzMzLjgzNiA1LjUzMzcgMzMuODUzMyA1LjkxMTcgMzMuODQxNyA2LjI0NTcyQzMzLjgyNSA2LjczNjU5IDMzLjc5NzIgNi44OTIzIDMzLjY5ODggNy4wNTYxMUMzMy42MjUzIDcuMTc3NyAzMy40NjMyIDcuMzE2NiAzMy4wMTE3IDcuNTQ4MTdMMjUuMzcxNiA3LjU3NTRMMjUuMjEyNCA3LjcyMDY0QzI1LjExOTggNy44MDUyMSAyNS4wNTMyIDcuOTI3MyAyNS4wNTMyIDguMDExMjVDMjUuMDUzMiA4LjA5MDU1IDI1LjExNjMgOC4yMjc3NiAyNS4zMzI4IDguNDc0MzhMMzQuOTIxOCA4LjUzMjIzTDM1LjE2NzggOC42NjI0N0MzNS4zMDMyIDguNzM0MjUgMzUuNDg1NSA4Ljg4ODI2IDM1LjU3MjkgOS4wMDUxNUMzNS43Mjc1IDkuMjExODEgMzUuNzMyNyA5LjI0MTkzIDM1Ljc1MDYgMTAuMDkwNUMzNS43NjUxIDEwLjc2MTUgMzUuNzQ4OSAxMS4wMTczIDM1LjY4MjQgMTEuMTk1QzM1LjYzNDggMTEuMzIyNCAzNS41MTU2IDExLjQ5ODQgMzUuNDE3OCAxMS41ODU4QzM1LjMyIDExLjY3MzIgMzUuMTQyMyAxMS43NzEgMzUuMDIzMSAxMS44MDIzQzM0Ljg4NTMgMTEuODM4NyAzMi41MTY4IDExLjg2MDEgMjguNTU1IDExLjg1OTZDMjMuMjI4MyAxMS44NTkgMjIuMjUwNyAxMS44NDYzIDIxLjk0MjIgMTEuNzczM0MyMS43NDMxIDExLjcyNTkgMjEuNDQzOSAxMS42MTc2IDIxLjI3NjYgMTEuNTMzMUMyMS4xMDkzIDExLjQ0ODYgMjAuODMzMiAxMS4yNDY1IDIwLjY2MjQgMTEuMDg0NUMyMC40OTIzIDEwLjkyMjQgMjAuMjkwOCAxMC42ODU2IDIwLjIxNTYgMTAuNTU4M0MyMC4xNDA0IDEwLjQzMDkgMjAuMDIwNiAxMC4xODMyIDE5Ljk0OTkgMTAuMDA4M0MxOS44Mjg0IDkuNzA3OTQgMTkuODE5NyA5LjU4NzQ5IDE5Ljc5ODMgNy44NjY1N0MxOS43NzYzIDYuMTE5NTUgMTkuNzgwNCA2LjAzMDk2IDE5Ljg5NjEgNS43NTM2NkMxOS45NjI3IDUuNTk0NDkgMjAuMTQxIDUuMzQwOTUgMjAuMjkyNiA1LjE4OTg2WiIgZmlsbD0iI0Y4RjhGNiIvPgo8cGF0aCBpZD0iVmVjdG9yXzIiIGQ9Ik0yMC43NDEyIDAuMzY1NTYzQzIwLjg2ODUgMC4yOTE0NjggMjEuMTE2MiAwLjE5MjQ4MSAyMS4yOTEgMC4xNDUwMTRDMjEuNTYzMSAwLjA3MjA3NyAyMi41NzA3IDAuMDU5MzQxNyAyOC4yMzY2IDAuMDU3MDI2QzM0LjUwNzMgMC4wNTQ3MTA4IDM0Ljg3NjYgMC4wNTk5MjA4IDM1LjA5NTQgMC4xNTg5MDdDMzUuMjIyNyAwLjIxNjIxNSAzNS4zOTg3IDAuMzQ1ODgxIDM1LjQ4NjEgMC40NDcxODNDMzUuNTczNSAwLjU0NzkwNiAzNS42NzM2IDAuNzI4NTEzIDM1LjcwODQgMC44NDc3NkMzNS43NDU5IDAuOTc2MjY4IDM1Ljc2MzMgMS40MDYzNyAzNS43NTE4IDEuOTA0MkMzNS43MzQ0IDIuNjUxNTEgMzUuNzE3NiAyLjc2NzI4IDM1LjYwMTggMi45NjA2M0MzNS41MTMzIDMuMTA4MjQgMzUuMzc0NCAzLjIyNDAyIDM0Ljg2MzkgMy40NjgyOUwyMC42ODMzIDMuNDM4MTlMMjAuNDUxOCAzLjMxNjA1QzIwLjMyNDQgMy4yNDgzMyAyMC4xNTM3IDMuMTE4MDggMjAuMDczMiAzLjAyNjYyQzE5Ljk5MjIgMi45MzQ1OCAxOS44OTA5IDIuNzU1MTMgMTkuODQ4MSAyLjYyNzc4QzE5Ljc5NzcgMi40NzY2OSAxOS43NzkyIDIuMjI0ODkgMTkuNzk1NCAxLjkwNDJDMTkuODE2MiAxLjQ5NzI1IDE5Ljg1MDQgMS4zNTgzMiAxOS45OTE2IDEuMTAwNzJDMjAuMDg1NCAwLjkyODggMjAuMjQwNSAwLjcyMzg4MyAyMC4zMzYgMC42NDQ1NzVDMjAuNDMxNSAwLjU2NTI3MiAyMC42MTM4IDAuNDQwMjM3IDIwLjc0MTIgMC4zNjU1NjNaIiBmaWxsPSIjRjhGOEY2Ii8+CjxwYXRoIGlkPSJWZWN0b3JfMyIgZD0iTTk0LjMxNzUgMC4zNDEzNDdDOTQuNDMzMiAwLjIyODQ2OCA5NC42MzI0IDAuMTA2OTA1IDk0Ljc1OTkgMC4wNzE1OTQxQzk0LjkyNDcgMC4wMjUyODQ4IDk2Ljg0ODcgMC4wMDk2NTUzNiAxMDcuODk5IDAuMDI3NjAwM0wxMDguNTA2IDAuMTkxOTk5QzEwOC44NDEgMC4yODIzMDIgMTA5LjM0OCAwLjQ2NzU0IDEwOS42MzUgMC42MDQxNTVDMTA5LjkyMSAwLjc0MDc2OCAxMTAuMzIzIDAuOTc5MjU3IDExMC41MjcgMS4xMzM4MkMxMTAuNzMyIDEuMjg4MzggMTExLjAwNyAxLjU0NTM5IDExMS4xNCAxLjcwNDU4QzExMS4yNzIgMS44NjM3NyAxMTEuNDM1IDIuMDg0OSAxMTEuNTAyIDIuMTk2NjJDMTExLjU2OSAyLjMwODM0IDExMS42OTEgMi41NzUyIDExMS43NzMgMi43ODk5NkMxMTEuODU0IDMuMDA0NzIgMTExLjk0MSAzLjMxNzMgMTExLjk2NCAzLjQ4NDZDMTExLjk4OCAzLjY1MTg5IDExMi4wMDQgNC4wNDg5OSAxMTEuOTk5IDQuMzY3MzdDMTExLjk5MyA0Ljc5Mjg0IDExMS45NTggNS4wNDU4MSAxMTEuODY1IDUuMzIyNUMxMTEuNzk0IDUuNTI5MTYgMTExLjY0MiA1Ljg1NTA0IDExMS41MjcgNi4wNDYwOEMxMTEuNDEgNi4yMzcxMSAxMTEuMTU4IDYuNTUyIDExMC45NjcgNi43NDUzNkMxMTAuNzc2IDYuOTM4NzIgMTEwLjQzNyA3LjIwNTU1IDExMC4yMTQgNy4zMzgxMUMxMDkuOTkxIDcuNDcwNjggMTA5LjYxMyA3LjY1NTMyIDEwOS4zNzUgNy43NDc5OEMxMDkuMTM2IDcuODQxMTUgMTA4Ljc0NSA3Ljk2MzMgMTA4LjUwNiA4LjAxODg5QzEwOC4xMjEgOC4xMDkxNyAxMDcuNTg5IDguMTI0MjMgMTAzLjc4IDguMTU0MzRDOTkuNTk0OCA4LjE4NzM0IDk5LjQ4NTMgOC4xOTA3OSA5OS4zNjEyIDguMzAzNjZDOTkuMjkxMiA4LjM2NzM0IDk5LjE5NyA4LjQ5MTI1IDk5LjE1MyA4LjU3ODY0Qzk5LjA5MDkgOC43MDA3OSA5OS4wNzE4IDkuMDM4MjYgOTkuMDcxOCAxMC4wMjU4Qzk5LjA3MTggMTEuMTM2MSA5OS4wNTc3IDExLjM0MTYgOTguOTcwMiAxMS41MTY0Qzk4LjkwNDIgMTEuNjQ4NCA5OC43Nzg0IDExLjc2NTMgOTguNjA4NSAxMS44NTE1Qzk4LjM1MTggMTEuOTgxOCA5OC4zMjM2IDExLjk4MzUgOTQuODU3IDExLjk1MDVMOTQuNjM0NiAxMS43NzExQzk0LjUxMjggMTEuNjcyNyA5NC4zODAyIDExLjUyOTEgOTQuMzQwNyAxMS40NTI3Qzk0LjI4NzYgMTEuMzQ5MSA5NC4yNjkgMTAuNjcyNCA5NC4yNjg1IDguNzY2NzlDOTQuMjY3MyA2LjcwODkxIDk0LjI4MjYgNi4xNjQxNSA5NC4zNTAzIDUuOTMwMzJDOTQuNDAyNyA1Ljc1MjAyIDk0LjUzMDMgNS41MzMyMSA5NC42ODM3IDUuMzYwMTNDOTQuODI3NiA1LjE5OTIgOTUuMDY4NSA1LjAxNDU1IDk1LjU3MDEgNC43NzI1OEwxMDEuMDEgNC43NDM2NEMxMDQuOTU1IDQuNzIyOCAxMDYuNDg0IDQuNjk2MTcgMTA2LjU2NyA0LjY0ODEzQzEwNi42MzEgNC42MTE2NiAxMDYuNzI4IDQuNTMzNTEgMTA2Ljc4NCA0LjQ3NDQ3QzEwNi44MzggNC40MTU0MiAxMDYuODk5IDQuMjc2NDkgMTA2LjkxNyA0LjE2NDc3QzEwNi45NCA0LjAxODMxIDEwNi45MTYgMy45MTAwNyAxMDYuODMxIDMuNzc0MDNDMTA2Ljc0NiAzLjYzOTc0IDEwNi42MjEgMy41NTI5MSAxMDYuMzk0IDMuNDcwMTNDMTA2LjA4MyAzLjM1NzI1IDEwNS45MyAzLjM1NDM2IDEwMC41MzMgMy4zNTM3N0M5Ny4wNDM5IDMuMzUzNzcgOTQuOTEwNSAzLjMzMjM1IDk0Ljc3NCAzLjI5NTg5Qzk0LjY1NSAzLjI2NDYzIDk0LjQ3NDQgMy4xNjY4IDk0LjM3MzQgMy4wNzkzOUM5NC4yNzI0IDIuOTkxOTkgOTQuMTQyNiAyLjgxNjAxIDk0LjA4NTYgMi42ODg2NkM5NC4wMDI3IDIuNTA1NzQgOTMuOTgwNyAyLjMwNjAzIDkzLjk4MDEgMS43MzM1MkM5My45Nzk2IDEuMzM1ODQgOTQuMDA3OCAwLjkwNTc0NSA5NC4wNDMzIDAuNzc4MzkyQzk0LjA3ODkgMC42NDgxNDcgOTQuMTk5MSAwLjQ1NzEyIDk0LjMxNzUgMC4zNDEzNDdaIiBmaWxsPSIjRjhGOEY2Ii8+CjxwYXRoIGlkPSJWZWN0b3JfNCIgZD0iTTgwLjc5NTcgMC4zNDA2NTJDODAuOTc5MSAwLjI0Njg3NiA4MS4yNjUyIDAuMTMyODM4IDgxLjQzMjcgMC4wODc2ODY2QzgxLjY1MzQgMC4wMjc0ODQ1IDgyLjEwMjUgMC4wMDMxNzIwNyA4My4wNjc5IDAuMDAwMjc3NzMxQzg0LjEwMDQgLTAuMDAyNjE2NjEgODQuNDc3MyAwLjAxNjQ4NiA4NC43NDY1IDAuMDg3MTA4MUM4NC45MzcyIDAuMTM2ODkxIDg1LjIyMjEgMC4yNDc0NTQgODUuMzc5IDAuMzMzMTI3Qzg1LjUzNTMgMC40MTg3OTkgODUuNzc2MiAwLjU5MzAzOCA4NS45MTI3IDAuNzIwMzkxQzg2LjA0OTkgMC44NDc3MzggODYuNTE5MyAxLjQ0Njg3IDg2Ljk1NTQgMi4wNTE3OEM4Ny4zOTIyIDIuNjU2NyA4OC4yNzM1IDMuODgxMDEgODguOTE0NSA0Ljc3MjQ2Qzg5LjU1NDMgNS42NjM5NCA5MC40MTcgNi44NjIxOSA5MC44MyA3LjQzNTI1QzkxLjI0MzYgOC4wMDgzNiA5MS44MjY1IDguODE1ODcgOTIuMTI0OSA5LjIyOTc2QzkyLjQyNCA5LjY0MzY0IDkyLjg3MiAxMC4yNzUyIDkzLjEyMDggMTAuNjMzNUM5My4zNjkxIDEwLjk5MTggOTMuNTc0NCAxMS4zMzA0IDkzLjU3NSAxMS4zODZDOTMuNTc2MSAxMS40NDE2IDkzLjUyMzcgMTEuNTU5MSA5My40NTg4IDExLjY0NjVDOTMuMzkyMiAxMS43MzY4IDkzLjI0NzggMTEuODMwNiA5My4xMjQyIDExLjg2M0M5Mi45OTY3IDExLjg5NzIgOTEuOTA3MSAxMS45MjAzIDkwLjQ3NjMgMTEuOTE5N0M4OC4yMzYzIDExLjkxOTIgODguMDI3NSAxMS45MTA1IDg3LjgxNDIgMTEuODEyMUM4Ny42ODY3IDExLjc1MyA4Ny41Mjg3IDExLjY0MzEgODcuNDYzMyAxMS41NjcyQzg3LjM5NzIgMTEuNDkxNCA4Ny4wMDQ1IDEwLjk2MDYgODYuNTkxIDEwLjM4NzVDODYuMTc3NCA5LjgxNDQxIDg1LjQzNDggOC43ODUxOSA4NC45NDA2IDguMTAwOTZDODQuNDQ2OSA3LjQxNjc0IDgzLjc3MTUgNi40NzMxNSA4My40Mzk3IDYuMDA0M0M4My4xMDc5IDUuNTM1OTkgODIuODIzNiA1LjE1Mjc4IDgyLjgwNzIgNS4xNTIyQzgyLjc5MDkgNS4xNTIyIDgyLjY2MTEgNS4zMTM3MSA4Mi41MTc4IDUuNTExMUM4Mi4zNzUgNS43MDg0OSA4MS43MzYzIDYuNTQ5NTcgODEuMDk5OCA3LjM4MDg1QzgwLjQ2MzQgOC4yMTIwOCA3OS41Nzc2IDkuMzcwNDEgNzkuMTMxOCA5Ljk1NTY0Qzc4LjY4NjEgMTAuNTQwOSA3OC4xOTEyIDExLjE3NTMgNzguMDMyMSAxMS4zNjU4Qzc3Ljg2MjMgMTEuNTY5NSA3Ny42NDczIDExLjc1NDggNzcuNTExMyAxMS44MTU1Qzc3LjMwMiAxMS45MDkzIDc3LjA2MzMgMTEuOTE5MiA3NC45OTM3IDExLjkxODZDNzMuNzM2NiAxMS45MTg2IDcyLjYwMzEgMTEuODk0OCA3Mi40NzU2IDExLjg2NTNDNzIuMzQ4NiAxMS44MzU4IDcyLjE4NTYgMTEuNzQ1NSA3Mi4xMTM5IDExLjY2MzlDNzIuMDQyMiAxMS41ODI4IDcxLjk4NDEgMTEuNDQ0NSA3MS45ODUzIDExLjM1NzFDNzEuOTg1OCAxMS4yNjE1IDcyLjA4MzQgMTEuMDcxMSA3Mi4yMjg0IDEwLjg3OTVDNzIuMzYxNiAxMC43MDQ3IDcyLjY2NzQgMTAuMzEyMiA3Mi45MDc4IDEwLjAwODNDNzMuMTQ3NiA5LjcwMzgxIDczLjQwMTUgOS4zNzg1MSA3My40NzIgOS4yODQ3MkM3My41NDIgOS4xOTA5OCA3My45Mjc5IDguNjk3MTcgNzQuMzMwMiA4LjE4Nzc5Qzc0LjczMTkgNy42NzgzNiA3NS43ODI1IDYuMzM2NTcgNzYuNjY0NCA1LjIwNjYxQzc3LjU0NjkgNC4wNzY2NyA3OC42NTMzIDIuNjU2NyA3OS4xMjMzIDIuMDUxNzhDNzkuNTkzMyAxLjQ0Njg3IDgwLjA4NzEgMC44NTIzNzQgODAuMjIwOCAwLjczMTM4OUM4MC4zNTM5IDAuNjA5ODI2IDgwLjYxMjkgMC40MzM4NSA4MC43OTU3IDAuMzQwNjUyWiIgZmlsbD0iI0Y4RjhGNiIvPgo8cGF0aCBpZD0iVmVjdG9yXzUiIGQ9Ik01NS44NzE4IDAuMzI5Njc2QzU1Ljk2MzMgMC4yNDIyNjcgNTYuMTQyMSAwLjEzMjI4MiA1Ni4yNjk0IDAuMDg1OTcyNkM1Ni40Njg5IDAuMDEyNDU2NiA1Ny43MDY4IDAuMDAyNjE1ODkgNjUuMzI3OSAwLjAxMzYxNDRDNzQuMDI3MiAwLjAyNTc3MDYgNzQuMTU4MSAwLjAyNzUwNzIgNzQuMzgzMiAwLjE0MTU0NEM3NC41MjAzIDAuMjExMDA4IDc0LjY3NzggMC4zNjE1MTQgNzQuOTQxMyAwLjc3ODI5Nkw3NC45MjQzIDEuNzM4MDZDNzQuOTA3NCAyLjY1NjczIDc0LjkwMDYgMi43MDcwOSA3NC43NTc5IDIuOTI0NzRDNzQuNjc2NiAzLjA0OTIgNzQuNTA2OCAzLjIwMzc2IDc0LjM4MTUgMy4yNjc0M0M3NC4xNjQzIDMuMzc3OTkgNzQuMDA5MSAzLjM4NDM2IDcwLjg3MTUgMy40MTIxNUM2Ny44MjA3IDMuNDM4NzggNjcuNTgxNCAzLjQ0ODYyIDY3LjQ4NTUgMy41NDQxM0M2Ny4zODk2IDMuNjQwOCA2Ny4zODA2IDMuOTAzMDMgNjcuMzUzNSA3LjUxOTgxQzY3LjMyNTMgMTEuMzQzMiA2Ny4zMjMgMTEuMzk0MiA2Ny4yMDI4IDExLjU1NTdDNjcuMTM1NyAxMS42NDU0IDY2Ljk5MjQgMTEuNzcxIDY2Ljg4NDYgMTEuODM0N0M2Ni43MDE4IDExLjk0MjMgNjYuNTY1MiAxMS45NTE2IDY0LjkyMjggMTEuOTY5QzYzLjc4NzUgMTEuOTgwNSA2My4wNzk0IDExLjk2NTUgNjIuOTQgMTEuOTI1NkM2Mi44MjEgMTEuODkxNCA2Mi42Mjk3IDExLjc3OTEgNjIuNTE2MyAxMS42NzU1QzYyLjQwMjkgMTEuNTcxOCA2Mi4yODYxIDExLjM5NjUgNjIuMjU2OCAxMS4yODQ4QzYyLjIyNjMgMTEuMTcwNyA2Mi4yMDIgOS40NDg1OSA2Mi4yMDA5IDcuMzQ4NDdDNjIuMTk5MiAzLjg5MzE4IDYyLjE5MTkgMy42MDcyMyA2Mi4wOTkzIDMuNTExNzJDNjIuMDA2MiAzLjQxNTYyIDYxLjgxMzggMy40MDg2NyA1OS4yNSAzLjQxMDk5QzU3LjI5ODkgMy40MTMzIDU2LjQ0MTggMy4zOTQyIDU2LjI5ODQgMy4zNDYxNUM1Ni4xODcyIDMuMzA5MTEgNTYuMDI0IDMuMjMwMzggNTUuOTM2NiAzLjE3MTkyQzU1Ljg0OTIgMy4xMTI4NyA1NS43MjUzIDIuOTYwNjMgNTUuNjYxNyAyLjgzMzI4QzU1LjU2MTUgMi42MzI0MiA1NS41NDU5IDIuNDg1OTYgNTUuNTQ1OSAxLjczMzQzQzU1LjU0NTkgMS4xMjU2MiA1NS41Njk3IDAuODA4Mzk4IDU1LjYyNTggMC42NzY5OThDNTUuNjY5MiAwLjU3MzM3OSA1NS43ODAzIDAuNDE3MDg1IDU1Ljg3MTggMC4zMjk2NzZaIiBmaWxsPSIjRjhGOEY2Ii8+CjxwYXRoIGlkPSJWZWN0b3JfNiIgZD0iTTQ3Ljc1ODMgOC4yMTAzMkM0OC4yMTM1IDcuNzU3NDkgNDguODk1MyA3LjA4MDI4IDQ5LjI3NDEgNi43MDU3NEM0OS42NTM2IDYuMzMxMjUgNDkuOTkyMyA2LjAyNTAyIDUwLjAyODEgNi4wMjUwMkM1MC4wNjM5IDYuMDI1MDIgNTAuNzAzNiA2LjU1NzMyIDUxLjQ0ODUgNy4yMDgyNkM1Mi4xOTQxIDcuODU5MTUgNTMuNTQ1OCA5LjA0ODc5IDU0LjQ1MjcgOS44NTIyM0M1NS4zNTk3IDEwLjY1NTYgNTYuMTM4MiAxMS4zNzIgNTYuMTgzOCAxMS40NDQ0QzU2LjIzMjIgMTEuNTIyMiA1Ni4yNDQxIDExLjYzODQgNTYuMjEzMyAxMS43Mjk1QzU2LjE4NDUgMTEuODE0MyA1Ni4xMDUzIDExLjkwNiA1Ni4wMzc5IDExLjkzNDFDNTUuOTcwNiAxMS45NjIxIDU0LjY5MTkgMTEuOTgzOCA1My4xOTcyIDExLjk4MjZDNTAuNzY4MSAxMS45ODAyIDUwLjQ1NiAxMS45NjkyIDUwLjI2NDUgMTEuODgwM0M1MC4xNDYgMTEuODI1NCA0OS4zNTY4IDExLjE3OTggNDguNTExIDEwLjQ0NTlDNDcuNjY0MyA5LjcxMTQgNDYuOTYyOSA5LjA5Mzc5IDQ2Ljk1MTcgOS4wNzI3NEM0Ni45NDExIDkuMDUxNzQgNDcuMzAzOCA4LjY2MzcyIDQ3Ljc1ODMgOC4yMTAzMloiIGZpbGw9IiNGOEY4RjYiLz4KPHBhdGggaWQ9IlZlY3Rvcl83IiBkPSJNNDguMjg3MiAxLjQ2NzU0QzQ5LjE4NjggMC42NTAyOTggNDkuNzE4NyAwLjIxMjg0OSA0OS44ODI5IDAuMTU1MTk4QzUwLjA4NjMgMC4wODM5MTQgNTAuNTcxIDAuMDcxMDU5MiA1Mi43MTE3IDAuMDgxNTc2OEM1NS4yMDUzIDAuMDkzODQ3NCA1NS4yOTg2IDAuMDk4NTIxNyA1NS4zOTc1IDAuMjExMjkyQzU1LjQ1MzYgMC4yNzU1NjUgNTUuNDkwOCAwLjM3MTk3NCA1NS40Nzk2IDAuNDI1NzI5QzU1LjQ2ODMgMC40ODAwNyA1NC44ODgyIDEuMDQ1MDkgNTQuMTkwMyAxLjY4MTk4QzUzLjQ5MTcgMi4zMTk0NSA1Mi4yNjU2IDMuNDU4MjUgNTEuNDYzOSA0LjIxMzc1QzUwLjY2MjkgNC45NjkyNSA0OS45Nzk3IDUuNTkzMjggNDkuOTQ1MyA1LjYwMTQ2QzQ5LjkxMSA1LjYwOTY0IDQ5LjIyIDQuOTcyMTcgNDguNDA5OSA0LjE4NDUzQzQ3LjU5OTggMy4zOTY4OSA0Ni45MzY5IDIuNzM5NTYgNDYuOTM2OSAyLjcyMzc4QzQ2LjkzNjkgMi43MDggNDcuNTQ0NCAyLjE0MjQgNDguMjg3MiAxLjQ2NzU0WiIgZmlsbD0iI0Y4RjhGNiIvPgo8cGF0aCBpZD0iVmVjdG9yXzgiIGQ9Ik0zNi4zMDEyIDAuMzIzNzAyQzM2LjI5NDkgMC4yNzY5NTggMzYuMzYzNiAwLjE4NDYzOSAzNi40NTU1IDAuMTE5MTk3QzM2LjYxNTQgMC4wMDQwOTAwOSAzNi43MDUyIDAgMzkuMjM4IDBDNDEuMTg3MyAwIDQxLjkwMDYgMC4wMTg2OTc2IDQyLjAzNjEgMC4wNzMwMzc1QzQyLjEzNjMgMC4xMTMzNTQgNDIuNTM5IDAuNDcyMTE1IDQyLjkzMDQgMC44NzA2MDZDNDMuMzIyNCAxLjI2ODUxIDQzLjczNzcgMS42OTMzIDQzLjg1MzQgMS44MTMwOEM0My45NjkyIDEuOTMzNDUgNDQuNDU4OCAyLjQyMDc2IDQ0Ljk0MDYgMi44OTYzOEM0NS40MjMyIDMuMzcxOTkgNDYuMDgyNiA0LjAyNTgzIDQ2LjQwNjYgNC4zNDg5NUM0Ni43MzA3IDQuNjcyNjUgNDcuMTY0OSA1LjExNDk3IDQ3LjM3MSA1LjMzMTc0QzQ3LjU4MzYgNS41NTQ5NCA0Ny43Mzg2IDUuNzc0NjYgNDcuNzI4OCA1LjgzODM0QzQ3LjcxODkgNS45MDAyNiA0Ny4zNzgxIDYuMjYxOTYgNDYuOTcwNSA2LjY0MTcyQzQ2LjU2MzcgNy4wMjIwOSA0NS40NzQ0IDguMDQ0NjQgNDQuNTUwNiA4LjkxNDY0QzQzLjYyNjggOS43ODQ3IDQyLjU1NTggMTAuODA0MyA0Mi4xNyAxMS4xODEyQzQxLjc4NDIgMTEuNTU3NSA0MS40MjkzIDExLjg3NzcgNDEuMzgwOSAxMS44OTI4QzQxLjMzMjUgMTEuOTA3NSA0MC4xMTc3IDExLjkxOTEgMzguNjgwNCAxMS45MThDMzYuMzAzMyAxMS45MTY4IDM2LjA1NjQgMTEuOTA3NSAzNS45NDI3IDExLjgxNTdDMzUuODc0IDExLjc2MDggMzUuODE3OSAxMS42NjI2IDM1LjgxOTMgMTEuNTk4M0MzNS44MiAxMS41MzIzIDM2LjI1MjEgMTEuMDc2NiAzNi44MTY3IDEwLjU0NjZDMzcuMzYzOSAxMC4wMzI1IDM4LjM5NzggOS4wNzI0NSAzOS4xMTMyIDguNDEzOTJDMzkuODI4NyA3Ljc1NTQgNDAuNzY5MiA2Ljg5NDE3IDQxLjk5NDYgNS43ODQ1N0w0MS41NjA1IDUuMzYwOTVDNDEuMzIyIDUuMTI3ODIgNDAuODQwOCA0LjY2MzMgNDAuNDkwOCA0LjMyODVDNDAuMTQxNSAzLjk5MzY5IDM5LjIxMDcgMy4xMTMxNSAzOC40MjMgMi4zNzEwOUMzNy42MzUzIDEuNjI5NjEgMzYuODM4NSAwLjg4NDYzMiAzNi42NTE5IDAuNzE1NzY2QzM2LjQ2NTMgMC41NDY5MDUgMzYuMzA3NSAwLjM3MDQ0NiAzNi4zMDEyIDAuMzIzNzAyWiIgZmlsbD0idXJsKCNwYWludDBfbGluZWFyXzBfNTIpIi8+CjxwYXRoIGlkPSJWZWN0b3JfOSIgZD0iTTIuOTAzMTIgMC4xMTQxODZDMy4wOTQzOSAwLjA4MDU2NzUgMy4yNjIzIDAuMDQxMTUzMyAzLjI3NjgyIDAuMDI2NjYyN0MzLjI5MTM0IDAuMDEyMTcyMSAzLjc4ODEzIDAuMDAwNTc5NjIzIDQuMzgxNSAwLjAwMDU3OTYyM0M1LjQxMjk2IDAuMDAxNzM4ODcgNS40ODMwMiAwLjAwODY5NDM5IDUuOTk2MiAwLjE3MzMwOEM2LjI5NzMzIDAuMjcwMTA1IDYuNzI0NjggMC40NjcxNzcgNi45Njk2MiAwLjYyMTk0QzcuMjYxMjcgMC44MDYyNTggNy44MDgzNSAxLjI5NTQ2IDguNjEwODUgMi4wODk1NUM5LjI3MzY2IDIuNzQ1MSAxMC40ODY5IDMuOTU3NjcgMTEuMzA4MiA0Ljc4NDhDMTIuMTI5NCA1LjYxMTkyIDEyLjk4NzMgNi40NzE1MSAxMy42MjggNy4xMDAzOEwxMy42MzM2IDAuNjA4NjA0TDEzLjc4MTQgMC40MDU3MzdDMTMuODYyOCAwLjI5Mzg3IDE0LjAzMzIgMC4xNTcwNzggMTQuMTYwMSAwLjEwMTQzNUMxNC4zNjQgMC4wMTIxNzIxIDE0LjYwODMgMCAxNi4yMDY2IDBDMTcuOTA5NyAwLjAwMDU3OTYyMyAxOC4wMzQxIDAuMDA3NTM1MSAxOC4yMjY2IDAuMTE1OTI1QzE4LjMzOTYgMC4xNzk2ODQgMTguNDg4NiAwLjMxNjQ3NSAxOC41NTggMC40MjAyMjhDMTguNjgwNSAwLjYwMzk2OCAxOC42ODM2IDAuNzEyOTM2IDE4LjY4NDMgNC44MjUzOEMxOC42ODQzIDguOTE1NzcgMTguNjgwNSA5LjA1NjYgMTguNTUxNyA5LjUyMDM2QzE4LjQ3OTEgOS43ODM0NSAxOC4zNjg2IDEwLjA4OTUgMTguMzA2OCAxMC4yMDE0QzE4LjI0NDMgMTAuMzEyNyAxOC4wODMzIDEwLjUyNzEgMTcuOTQ5NSAxMC42NzczQzE3LjgxNTcgMTAuODI3NCAxNy41NDkyIDExLjA1OTIgMTcuMzU4NiAxMS4xOTI1QzE3LjE2OCAxMS4zMjU4IDE2Ljg5MDkgMTEuNDgzNSAxNi43NDMyIDExLjU0MjZDMTYuNTk1NSAxMS42MDE3IDE2LjQ2NDggMTEuNjQ0MSAxNi40NTI4IDExLjYzNkMxNi40NDA4IDExLjYyNzggMTYuMzkxNiAxMS42NTIyIDE2LjM0MjQgMTEuNjg5OUMxNi4yOTM3IDExLjcyNzYgMTYuMTgzMiAxMS43NzIyIDE2LjA5NjEgMTEuNzg5NUMxNi4wMDk3IDExLjgwNjQgMTUuODI0NyAxMS44NDY5IDE1LjY4NTggMTEuODc4OEMxNS41NDcgMTEuOTExMyAxNC45NjQ5IDExLjkzOCAxNC4zOTE4IDExLjkzOTFDMTMuNTMwMSAxMS45NDAzIDEzLjI2ODIgMTEuOTIgMTIuODc2OCAxMS44MjA4QzEyLjYxNjcgMTEuNzU0OCAxMi4yMTkxIDExLjYwNjQgMTEuOTkzIDExLjQ5MDVDMTEuNzY3NyAxMS4zNzQ1IDExLjQyNTYgMTEuMTM1MSAxMS4yMzM3IDEwLjk1NzhDMTEuMDQxOCAxMC43ODEgMTAuMzQ1NSAxMC4wOTA3IDkuNjg3MTMgOS40MjQ3QzkuMDI4NzIgOC43NTgxMyA4LjQ0NjEgOC4xNzA5OCA4LjM5MjQ0IDguMTIwNTVDOC4zMzg3OCA4LjA2OTU1IDcuOTk5MTcgNy43Mjc1NSA3LjYzNjgyIDcuMzYxMjFDNy4yNzQ0NyA2Ljk5NDMgNi43NzgzNCA2LjQ5ODc0IDYuNTM0MDMgNi4yNTk5MkM2LjI4OTc3IDYuMDIwNTUgNS44NTQ4MSA1LjU5MDQ4IDUuMDQzNjggNC43ODE5TDUuMDQ2ODMgOC4wMTMyOEM1LjA0OTM2IDEwLjk3NDYgNS4wMzk4OSAxMS4yNjIxIDQuOTM4ODkgMTEuNDU2M0M0Ljg3ODI5IDExLjU3MjIgNC43NDMyIDExLjcyMjMgNC42MzkwNSAxMS43ODk1QzQuNDU2NjIgMTEuOTA2NyA0LjM3ODM0IDExLjkxMTMgMi41MjQzOCAxMS45MTEzQzAuNjcwNDE1IDExLjkxMTMgMC41OTIxMzkgMTEuOTA2NyAwLjQwOTcwOCAxMS43ODk1QzAuMzA1NTUzIDExLjcyMjMgMC4xNzA0NjcgMTEuNTcyMiAwLjEwOTg2NyAxMS40NTYzQzAuMDA3NjA1NjEgMTEuMjYwOSAtMC4wMDA2MDA1NTcgMTAuOTMyMyAzLjA2ODllLTA1IDcuMTcyODNDMy4wNjg5ZS0wNSA0LjgyMTg5IDAuMDI1OTExNyAyLjk1Mzc3IDAuMDYxMjYxNSAyLjc1MzIxQzAuMDk1MzQ4NCAyLjU1OTYyIDAuMjM5OTAzIDIuMTg2OTIgMC4zODY5ODQgMS45MTI3NkMwLjU4MDE0MyAxLjU1MjIzIDAuNzYyNTc2IDEuMzE4NjUgMS4wNjY4MyAxLjA0MTAxQzEuMzY1NDEgMC43NjkxNiAxLjYzNDk2IDAuNTkyOTU4IDIuMDE5MzkgMC40MTg0ODlDMi4zMTQ4MSAwLjI4NDU5NSAyLjcxMjQ5IDAuMTQ3ODA0IDIuOTAzMTIgMC4xMTQxODZaIiBmaWxsPSIjRjhGOEY2Ii8+CjwvZz4KPGRlZnM+CjxsaW5lYXJHcmFkaWVudCBpZD0icGFpbnQwX2xpbmVhcl8wXzUyIiB4MT0iLTAuMzQ2MTEzIiB5MT0iLTkuOTUwMTUiIHgyPSI5MC44NDcxIiB5Mj0iMjkuOTM0NiIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPgo8c3RvcCBzdG9wLWNvbG9yPSIjNzY1NTFEIi8+CjxzdG9wIG9mZnNldD0iMC4xNyIgc3RvcC1jb2xvcj0iI0I4OEEzMiIvPgo8c3RvcCBvZmZzZXQ9IjAuMzQiIHN0b3AtY29sb3I9IiNGNkRFQTAiLz4KPHN0b3Agb2Zmc2V0PSIwLjQ5IiBzdG9wLWNvbG9yPSIjQzlBMzRFIi8+CjxzdG9wIG9mZnNldD0iMC42NSIgc3RvcC1jb2xvcj0iI0ZCRThCMiIvPgo8c3RvcCBvZmZzZXQ9IjAuODIiIHN0b3AtY29sb3I9IiNBNzdBMjgiLz4KPHN0b3Agb2Zmc2V0PSIwLjk3IiBzdG9wLWNvbG9yPSIjRDhCNDVGIi8+CjwvbGluZWFyR3JhZGllbnQ+CjxjbGlwUGF0aCBpZD0iY2xpcDBfMF81MiI+CjxyZWN0IHdpZHRoPSIxMTIiIGhlaWdodD0iMTIiIGZpbGw9IndoaXRlIi8+CjwvY2xpcFBhdGg+CjwvZGVmcz4KPC9zdmc+Cg==";

const profileIcons = {
  location: "data:image/svg+xml;base64,PHN2ZyBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJub25lIiBvdmVyZmxvdz0idmlzaWJsZSIgc3R5bGU9ImRpc3BsYXk6IGJsb2NrOyIgd2lkdGg9IjEyIiBoZWlnaHQ9IjEyIiB2aWV3Qm94PSIwIDAgMTIgMTIiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxnIGlkPSJjYXJib246bG9jYXRpb24iPgo8cGF0aCBpZD0iVmVjdG9yIiBkPSJNNiA2Ljc1QzUuNjI5MTYgNi43NSA1LjI2NjY1IDYuNjQwMDMgNC45NTgzMSA2LjQzNDAxQzQuNjQ5OTYgNi4yMjc5OCA0LjQwOTY0IDUuOTM1MTQgNC4yNjc3MyA1LjU5MjUzQzQuMTI1ODEgNS4yNDk5MiA0LjA4ODY4IDQuODcyOTIgNC4xNjEwMyA0LjUwOTIxQzQuMjMzMzcgNC4xNDU0OSA0LjQxMTk1IDMuODExNCA0LjY3NDE3IDMuNTQ5MTdDNC45MzY0IDMuMjg2OTUgNS4yNzA0OSAzLjEwODM3IDUuNjM0MjEgMy4wMzYwM0M1Ljk5NzkyIDIuOTYzNjggNi4zNzQ5MiAzLjAwMDgxIDYuNzE3NTMgMy4xNDI3M0M3LjA2MDE0IDMuMjg0NjQgNy4zNTI5OCAzLjUyNDk2IDcuNTU5MDEgMy44MzMzMUM3Ljc2NTAzIDQuMTQxNjUgNy44NzUgNC41MDQxNiA3Ljg3NSA0Ljg3NUM3Ljg3NDQgNS4zNzIxIDcuNjc2NjcgNS44NDg2NyA3LjMyNTE3IDYuMjAwMTdDNi45NzM2NyA2LjU1MTY3IDYuNDk3MSA2Ljc0OTQgNiA2Ljc1Wk02IDMuNzVDNS43Nzc1IDMuNzUgNS41NTk5OSAzLjgxNTk4IDUuMzc0OTggMy45Mzk2QzUuMTg5OTggNC4wNjMyMSA1LjA0NTc4IDQuMjM4OTEgNC45NjA2NCA0LjQ0NDQ4QzQuODc1NDkgNC42NTAwNSA0Ljg1MzIxIDQuODc2MjUgNC44OTY2MiA1LjA5NDQ4QzQuOTQwMDIgNS4zMTI3MSA1LjA0NzE3IDUuNTEzMTYgNS4yMDQ1IDUuNjcwNUM1LjM2MTg0IDUuODI3ODMgNS41NjIyOSA1LjkzNDk4IDUuNzgwNTIgNS45NzgzOEM1Ljk5ODc1IDYuMDIxNzkgNi4yMjQ5NSA1Ljk5OTUxIDYuNDMwNTIgNS45MTQzNkM2LjYzNjA5IDUuODI5MjIgNi44MTE3OSA1LjY4NTAyIDYuOTM1NCA1LjUwMDAyQzcuMDU5MDIgNS4zMTUwMSA3LjEyNSA1LjA5NzUgNy4xMjUgNC44NzVDNy4xMjQ3IDQuNTc2NzIgNy4wMDYwOCA0LjI5MDc1IDYuNzk1MTcgNC4wNzk4M0M2LjU4NDI1IDMuODY4OTIgNi4yOTgyOCAzLjc1MDMgNiAzLjc1WiIgZmlsbD0iI0Q3QUQ1OCIvPgo8cGF0aCBpZD0iVmVjdG9yXzIiIGQ9Ik02IDExLjI1TDIuODM2NSA3LjUxOTEyQzIuNzkyNTQgNy40NjMxMSAyLjc0OTA0IDcuNDA2NzMgMi43MDYgNy4zNUMyLjE2NTg5IDYuNjM4MDIgMS44NzM5OSA1Ljc2ODY2IDEuODc1IDQuODc1QzEuODc1IDMuNzgwOTggMi4zMDk2IDIuNzMxNzcgMy4wODMxOCAxLjk1ODE4QzMuODU2NzcgMS4xODQ2IDQuOTA1OTggMC43NSA2IDAuNzVDNy4wOTQwMiAwLjc1IDguMTQzMjMgMS4xODQ2IDguOTE2ODIgMS45NTgxOEM5LjY5MDQgMi43MzE3NyAxMC4xMjUgMy43ODA5OCAxMC4xMjUgNC44NzVDMTAuMTI1OSA1Ljc2ODIzIDkuODM0MTIgNi42MzcxNiA5LjI5NDM3IDcuMzQ4ODhMOS4yOTQgNy4zNUM5LjI5NCA3LjM1IDkuMTgxNSA3LjQ5Nzc1IDkuMTY0NjIgNy41MTc2M0w2IDExLjI1Wk0zLjMwNDg3IDYuODk4MTNDMy4zMDQ4NyA2Ljg5ODEzIDMuMzkyMjUgNy4wMTM2MiAzLjQxMjEyIDcuMDM4MzdMNiAxMC4wOTA1TDguNTkxMjUgNy4wMzQyNUM4LjYwNzc1IDcuMDEzNjIgOC42OTU1IDYuODk3MzggOC42OTU4NyA2Ljg5N0M5LjEzNzMzIDYuMzE1NDMgOS4zNzU4OSA1LjYwNTE0IDkuMzc1IDQuODc1QzkuMzc1IDMuOTc5ODkgOS4wMTk0MiAzLjEyMTQ1IDguMzg2NDggMi40ODg1MUM3Ljc1MzU1IDEuODU1NTggNi44OTUxMSAxLjUgNiAxLjVDNS4xMDQ4OSAxLjUgNC4yNDY0NSAxLjg1NTU4IDMuNjEzNTEgMi40ODg1MUMyLjk4MDU4IDMuMTIxNDUgMi42MjUgMy45Nzk4OSAyLjYyNSA0Ljg3NUMyLjYyNDA3IDUuNjA1NjEgMi44NjI5MiA2LjMxNjM0IDMuMzA0ODcgNi44OTgxM1oiIGZpbGw9IiNEN0FENTgiLz4KPC9nPgo8L3N2Zz4K",
  time: "data:image/svg+xml;base64,PHN2ZyBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJub25lIiBvdmVyZmxvdz0idmlzaWJsZSIgc3R5bGU9ImRpc3BsYXk6IGJsb2NrOyIgd2lkdGg9IjEyIiBoZWlnaHQ9IjEyIiB2aWV3Qm94PSIwIDAgMTIgMTIiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxnIGlkPSJjYXJib246dGltZSIgY2xpcC1wYXRoPSJ1cmwoI2NsaXAwXzBfMTIpIj4KPHBhdGggaWQ9IlZlY3RvciIgZD0iTTYgMTEuMjVDNC45NjE2NSAxMS4yNSAzLjk0NjYxIDEwLjk0MjEgMy4wODMyNiAxMC4zNjUyQzIuMjE5OSA5Ljc4ODM0IDEuNTQ2OTkgOC45Njg0IDEuMTQ5NjMgOC4wMDkwOUMwLjc1MjI3MiA3LjA0OTc4IDAuNjQ4MzA1IDUuOTk0MTggMC44NTA4NzcgNC45NzU3OEMxLjA1MzQ1IDMuOTU3MzggMS41NTM0NiAzLjAyMTkyIDIuMjg3NjkgMi4yODc2OUMzLjAyMTkyIDEuNTUzNDYgMy45NTczOCAxLjA1MzQ1IDQuOTc1NzggMC44NTA4NzdDNS45OTQxOCAwLjY0ODMwNSA3LjA0OTc4IDAuNzUyMjcyIDguMDA5MDkgMS4xNDk2M0M4Ljk2ODQgMS41NDY5OSA5Ljc4ODM0IDIuMjE5OSAxMC4zNjUyIDMuMDgzMjZDMTAuOTQyMSAzLjk0NjYxIDExLjI1IDQuOTYxNjUgMTEuMjUgNkMxMS4yNSA3LjM5MjM5IDEwLjY5NjkgOC43Mjc3NCA5LjcxMjMxIDkuNzEyMzFDOC43Mjc3NCAxMC42OTY5IDcuMzkyMzkgMTEuMjUgNiAxMS4yNVpNNiAxLjVDNS4xMDk5OCAxLjUgNC4yMzk5NiAxLjc2MzkyIDMuNDk5OTMgMi4yNTgzOUMyLjc1OTkxIDIuNzUyODUgMi4xODMxNCAzLjQ1NTY2IDEuODQyNTQgNC4yNzc5M0MxLjUwMTk1IDUuMTAwMTkgMS40MTI4MyA2LjAwNDk5IDEuNTg2NDcgNi44Nzc5MUMxLjc2MDEgNy43NTA4MiAyLjE4ODY4IDguNTUyNjQgMi44MTgwMiA5LjE4MTk4QzMuNDQ3MzYgOS44MTEzMiA0LjI0OTE4IDEwLjIzOTkgNS4xMjIwOSAxMC40MTM1QzUuOTk1MDEgMTAuNTg3MiA2Ljg5OTgxIDEwLjQ5ODEgNy43MjIwOCAxMC4xNTc1QzguNTQ0MzQgOS44MTY4NiA5LjI0NzE1IDkuMjQwMDkgOS43NDE2MSA4LjUwMDA3QzEwLjIzNjEgNy43NjAwNSAxMC41IDYuODkwMDIgMTAuNSA2QzEwLjUgNC44MDY1MyAxMC4wMjU5IDMuNjYxOTMgOS4xODE5OCAyLjgxODAyQzguMzM4MDcgMS45NzQxMSA3LjE5MzQ3IDEuNSA2IDEuNVoiIGZpbGw9IiNEN0FENTgiLz4KPHBhdGggaWQ9IlZlY3Rvcl8yIiBkPSJNNy43MjEyNSA4LjI1TDUuNjI1IDYuMTUzNzVWMi42MjVINi4zNzVWNS44NDI1TDguMjUgNy43MjEyNUw3LjcyMTI1IDguMjVaIiBmaWxsPSIjRDdBRDU4Ii8+CjwvZz4KPGRlZnM+CjxjbGlwUGF0aCBpZD0iY2xpcDBfMF8xMiI+CjxyZWN0IHdpZHRoPSIxMiIgaGVpZ2h0PSIxMiIgZmlsbD0id2hpdGUiLz4KPC9jbGlwUGF0aD4KPC9kZWZzPgo8L3N2Zz4K",
  star: "data:image/svg+xml;base64,PHN2ZyBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJub25lIiBvdmVyZmxvdz0idmlzaWJsZSIgc3R5bGU9ImRpc3BsYXk6IGJsb2NrOyIgd2lkdGg9IjEyIiBoZWlnaHQ9IjEyIiB2aWV3Qm94PSIwIDAgMTIgMTIiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxnIGlkPSJiaTpzdGFyLWZpbGwiIGNsaXAtcGF0aD0idXJsKCNjbGlwMF8wXzcpIj4KPHBhdGggaWQ9IlZlY3RvciIgZD0iTTIuNzA5IDExLjU4MjJDMi40MTk1IDExLjczMDcgMi4wOTEgMTEuNDcwNSAyLjE0OTUgMTEuMTM4MkwyLjc3MiA3LjU5MDc1TDAuMTI5NzUgNS4wNzM3NUMtMC4xMTcgNC44MzgyNSAwLjAxMTI1IDQuNDA3NzUgMC4zNDIgNC4zNjEyNUw0LjAxNTUgMy44MzkyNUw1LjY1MzUgMC41OTRDNS44MDEyNSAwLjMwMTUgNi4yMDEgMC4zMDE1IDYuMzQ4NzUgMC41OTRMNy45ODY3NSAzLjgzOTI1TDExLjY2MDIgNC4zNjEyNUMxMS45OTEgNC40MDc3NSAxMi4xMTkzIDQuODM4MjUgMTEuODcxOCA1LjA3Mzc1TDkuMjMwMjUgNy41OTA3NUw5Ljg1Mjc1IDExLjEzODJDOS45MTEyNSAxMS40NzA1IDkuNTgyNzUgMTEuNzMwNyA5LjI5MzI1IDExLjU4MjJMNiA5Ljg5MDI1TDIuNzA5IDExLjU4MjJaIiBmaWxsPSIjRDdBRDU4Ii8+CjwvZz4KPGRlZnM+CjxjbGlwUGF0aCBpZD0iY2xpcDBfMF83Ij4KPHJlY3Qgd2lkdGg9IjEyIiBoZWlnaHQ9IjEyIiBmaWxsPSJ3aGl0ZSIvPgo8L2NsaXBQYXRoPgo8L2RlZnM+Cjwvc3ZnPgo="
};

export type ProfileViewInput = {
  name: string;
  category: string;
  market?: string;
  slug: string;
  hasMenu: boolean;
  language: "en" | "ar";
  location: string;
  opening: string;
  rating: string;
  hero?: ProfileSection;
  contact?: ProfileContact;
  contactHref: string;
  contactAddressUrl: string;
  reviewsUrl: string;
  hasQuickActions: boolean;
  sectionsHtml: string;
  renderImage: ProfileImageRenderer;
  safeHref: SafeHref;
  escapeHtml: EscapeHtml;
};

export function renderProfile(input: ProfileViewInput): string {
  const contactLink = renderContactLink(input);
  const fallbackActions = input.hasQuickActions ? "" : renderSnapshotActions(input);
  const menu = input.hasMenu ? renderMenuLink(input.slug, input.language) : "";
  const hero = renderProfileHero(input);
  const footer = renderProfileFooter(input);
  return `${renderBusinessMasthead(input.market, input.escapeHtml)}${hero}${contactLink}${fallbackActions}${input.sectionsHtml}${menu}${renderContactDetails(input)}${footer}`;
}

export function renderBusinessMasthead(market: string | undefined, escapeHtml: EscapeHtml): string {
  const location = text(market);
  const marketLabel = location ? `<span class="business-masthead-market" dir="auto">${escapeHtml(location.toLocaleUpperCase())}</span>` : "";
  return `<header class="business-masthead"><img class="business-masthead-brand" src="${NEXTAP_WORDMARK}" alt="NexTap" width="112" height="12">${marketLabel}</header>`;
}

export function renderProfileQuickActions(
  section: ProfileSection,
  language: "en" | "ar",
  safeHref: SafeHref,
  escapeHtml: EscapeHtml,
): string {
  const actions = actionLinks(section, safeHref, escapeHtml);
  if (!actions.length) return "";
  const title = text(section.title);
  const label = title || (language === "ar" ? "إجراءات سريعة" : "Quick actions");
  return `<section class="profile-actions-section" data-profile-actions aria-label="${escapeHtml(label)}">${title ? `<h2>${escapeHtml(title)}</h2>` : ""}<nav class="profile-actions">${actions.join("")}</nav></section>`;
}

export function renderProfileStyles(): string {
  return BASE_STYLES;
}

function renderProfileHero(input: ProfileViewInput): string {
  const content = input.hero?.content || {};
  const cover = input.renderImage(content.coverMediaId, content.coverAlt || input.name, "eager");
  const logo = input.renderImage(content.logoMediaId, content.logoAlt || `${input.name} logo`);
  const category = input.category ? `<p class="profile-category">${input.escapeHtml(input.category)}</p>` : "";
  const tagline = text(content.tagline) || text(content.description);
  const details = profileMetadata(input);
  const logoContent = logo || `<span class="profile-business-monogram" aria-hidden="true">${input.escapeHtml(input.name.slice(0, 1).toLocaleUpperCase())}</span>`;
  const nameWords = input.name.trim().split(/\s+/);
  const firstLine = input.escapeHtml(nameWords.shift() || input.name);
  const secondLine = nameWords.length ? `<span>${input.escapeHtml(nameWords.join(" "))}</span>` : "";
  return `<header class="profile-hero"><div class="profile-cover" aria-hidden="true">${cover}</div><div class="profile-hero-shade"></div>
<div class="profile-business-logo">${logoContent}</div><div class="profile-hero-copy"><h1><span>${firstLine}</span>${secondLine}</h1>
${category}${tagline ? `<p class="profile-tagline">${input.escapeHtml(tagline)}</p>` : ""}</div>${details}</header>`;
}

function profileMetadata(input: ProfileViewInput): string {
  const fields = [
    input.location ? `<span class="profile-meta-item"><img src="${profileIcons.location}" alt="" width="12" height="12"><span>${input.escapeHtml(input.location)}</span></span>` : "",
    input.opening ? `<span class="profile-meta-item"><img src="${profileIcons.time}" alt="" width="12" height="12"><bdi dir="auto">${input.escapeHtml(input.opening)}</bdi></span>` : "",
    input.rating ? `<span class="profile-meta-item"><img src="${profileIcons.star}" alt="" width="12" height="12"><span class="profile-rating">${input.escapeHtml(input.rating)}</span></span>` : "",
  ].filter(Boolean);
  return fields.length
    ? `<div class="profile-meta" aria-label="${input.language === "ar" ? "معلومات النشاط" : "Business information"}">${fields.join("")}</div>`
    : "";
}

function actionLinks(section: ProfileSection, safeHref: SafeHref, escapeHtml: EscapeHtml): string[] {
  return records(section.content?.items).filter((item) => item.enabled !== false).map((item) => {
    const label = text(item.label) || text(item.title) || text(item.provider);
    if (!label) return "";
    const href = actionHref(item, safeHref);
    if (!href) return `<span class="profile-action" aria-disabled="true">${actionIcon(item)}<span>${escapeHtml(label)}</span></span>`;
    const external = /^https:/i.test(href) ? ` target="_blank" rel="noopener noreferrer"` : "";
    const action = profileActionType(item);
    const actionAttribute = action ? ` data-profile-action="${action}"` : "";
    return `<a class="profile-action" href="${escapeHtml(href)}"${actionAttribute}${external}>${actionIcon(item)}<span>${escapeHtml(label)}</span></a>`;
  }).filter(Boolean);
}

function profileActionType(item: Record<string, unknown>): "phone" | "whatsapp" | "directions" | "" {
  const provider = text(item.provider).toLowerCase();
  if (provider === "phone" || provider === "call") return "phone";
  if (provider === "whatsapp") return "whatsapp";
  if (provider === "directions" || provider === "location" || provider === "maps") return "directions";
  return "";
}

function actionIcon(item: Record<string, unknown>): string {
  const provider = text(item.provider).toLowerCase();
  const icon = provider === "phone" || provider === "call" ? "phone"
    : provider === "whatsapp" ? "whatsapp"
    : provider === "directions" || provider === "location" || provider === "maps" ? "location"
    : provider === "reviews" || provider === "google" ? "review"
    : "link";
  return `<span class="profile-action-icon profile-action-icon--${icon}" aria-hidden="true"></span>`;
}

function actionHref(item: Record<string, unknown>, safeHref: SafeHref): string {
  const provider = text(item.provider).toLowerCase();
  if (provider === "phone" || provider === "call") {
    return safeHref(`tel:${text(item.value).replace(/[^+\d]/g, "")}`);
  }
  return safeHref(item.href) || safeHref(item.url);
}

function renderSnapshotActions(input: ProfileViewInput): string {
  const actions = [
    phoneAction(input),
    externalAction(input.contact?.fields?.find((field) => field.kind === "whatsapp")?.value, "WhatsApp", input, "whatsapp"),
    externalAction(input.contactAddressUrl, input.language === "ar" ? "الاتجاهات" : "Directions", input, "directions"),
    externalAction(input.reviewsUrl, input.language === "ar" ? "الآراء" : "Reviews", input),
  ].filter(Boolean);
  return actions.length
    ? `<section class="profile-actions-section"><nav class="profile-actions" aria-label="${input.language === "ar" ? "إجراءات سريعة" : "Quick actions"}">${actions.join("")}</nav></section>`
    : "";
}

function phoneAction(input: ProfileViewInput): string {
  const phone = input.contact?.primaryPhone;
  if (!phone?.trim()) return "";
  const href = input.safeHref(`tel:${phone.replace(/[^+\d]/g, "")}`);
  return href
    ? `<a class="profile-action" data-profile-action="phone" href="${input.escapeHtml(href)}"><span class="profile-action-icon profile-action-icon--phone" aria-hidden="true"></span><span>${input.language === "ar" ? "اتصال" : "Call"}</span></a>`
    : "";
}

function externalAction(value: unknown, label: string, input: ProfileViewInput, action?: "whatsapp" | "directions"): string {
  const href = input.safeHref(value);
  const actionAttribute = action ? ` data-profile-action="${action}"` : "";
  const icon = action === "whatsapp" ? "whatsapp" : action === "directions" ? "location" : "review";
  return href
    ? `<a class="profile-action"${actionAttribute} href="${input.escapeHtml(href)}" target="_blank" rel="noopener noreferrer"><span class="profile-action-icon profile-action-icon--${icon}" aria-hidden="true"></span><span>${label}</span></a>`
    : "";
}

function renderContactLink(input: ProfileViewInput): string {
  const contact = input.contact;
  if (contact?.version !== 1 || contact.enabled !== true || contact.showDownloadLink === false || !input.slug) return "";
  const label = input.language === "ar" ? "أضف إلى جهات الاتصال" : "Add to contacts";
  return `<div class="profile-contact-band"><a class="profile-contact-button" href="${input.escapeHtml(input.contactHref)}"><span class="profile-action-icon profile-action-icon--person" aria-hidden="true"></span><span>${label}</span></a></div>`;
}

function renderMenuLink(slug: string, language: "en" | "ar"): string {
  const path = `/b/${encodeURIComponent(slug)}/menu`;
  const label = language === "ar" ? "عرض القائمة كاملة" : "See the full menu";
  return `<p class="profile-menu-cta"><a href="${path}">${label}</a></p>`;
}

function renderContactDetails(input: ProfileViewInput): string {
  const contact = input.contact;
  if (contact?.version !== 1 || contact.enabled !== true) return "";
  const heading = input.language === "ar" ? "التواصل" : "Contact";
  const phone = contact.primaryPhone ? `<p><a href="${input.escapeHtml(input.safeHref(`tel:${contact.primaryPhone.replace(/[^+\d]/g, "")}`))}">${input.escapeHtml(contact.primaryPhone)}</a></p>` : "";
  const fields = (contact.fields || []).map((field) => `<p>${input.escapeHtml(field.label)}: ${input.escapeHtml(field.value)}</p>`).join("");
  return `<section class="profile-contact-details" id="contact"><h2>${heading}</h2><p>${input.escapeHtml(contact.displayName)}</p>${contact.organization ? `<p>${input.escapeHtml(contact.organization)}</p>` : ""}${phone}${fields}</section>`;
}

function renderProfileFooter(input: ProfileViewInput): string {
  const labels = input.language === "ar"
    ? { share: "مشاركة الصفحة", save: "حفظ جهة الاتصال", directions: "الاتجاهات" }
    : { share: "Share profile", save: "Save contact", directions: "Get directions" };
  const save = input.contact?.version === 1 && input.contact.enabled === true && input.slug
    ? `<a href="${input.escapeHtml(input.contactHref)}">${labels.save}</a>` : "";
  const directions = input.contactAddressUrl
    ? `<a href="${input.escapeHtml(input.contactAddressUrl)}" target="_blank" rel="noopener noreferrer">${labels.directions}</a>` : "";
  return `<footer class="profile-footer"><span class="profile-footer-brand">NexTap</span><div class="profile-footer-actions"><button type="button" data-share-profile hidden>${labels.share}</button>${save}${directions}<span role="status" aria-live="polite" data-share-status></span></div></footer><script>${renderShareScript(input.language)}</script>`;
}

function renderShareScript(language: "en" | "ar"): string {
  const messages = language === "ar"
    ? { copied: "تم نسخ رابط الصفحة.", unavailable: "تعذرت مشاركة الرابط من هذا المتصفح." }
    : { copied: "Profile link copied.", unavailable: "This browser could not share the profile link." };
  return `(function(){const button=document.querySelector('[data-share-profile]');const status=document.querySelector('[data-share-status]');if(!button||!status)return;document.documentElement.classList.add('js-enabled');button.hidden=false;button.addEventListener('click',async function(){try{if(navigator.share){await navigator.share({title:document.title,url:location.href});return}if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(location.href);status.textContent=${JSON.stringify(messages.copied)};return}status.textContent=${JSON.stringify(messages.unavailable)}}catch(error){if(error&&error.name==='AbortError')return;status.textContent=${JSON.stringify(messages.unavailable)}}})})();`;
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object" && !Array.isArray(entry)) : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

const BASE_STYLES = `
  * { box-sizing: border-box; }
  html { background: #e7dac3; scroll-behavior: smooth; }
  body { margin: 0; background: #e7dac3; color: #491024; font: 15px/1.55 "Instrument Sans", "DM Sans", system-ui, sans-serif; }
  body > main { width: min(100%, 430px); min-height: 100vh; margin: auto; padding: 0; overflow-x: clip; overflow-y: visible; background: #e7dac3; }
  #public-profile-view { padding: 0; border: 0; background: transparent; }
  a { color: inherit; overflow-wrap: anywhere; text-underline-offset: 3px; }
  button, input, select { font: inherit; }
  button { cursor: pointer; }
  ::selection { background: #d7ad58; color: #491024; }
  :focus-visible { outline: 3px solid #d7ad58; outline-offset: 3px; }
  .business-masthead { display: flex; min-height: 66px; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 18px; background: #491024; color: #f8f4eb; }
  .business-masthead-brand { display: block; width: 112px; height: 12px; flex: 0 0 112px; }
  .business-masthead-market { color: #d7ad58; font: 500 10px/1.4 "IBM Plex Mono", ui-monospace, monospace; text-align: end; text-transform: uppercase; }
  .profile-hero { position: relative; display: block; min-height: 467px; padding: 0; overflow: hidden; background: #490f24; color: #f8f4eb; isolation: isolate; }
  .profile-cover { position: absolute; top: 55%; right: 0; bottom: 0; left: 0; z-index: -2; }
  .profile-cover img { width: 100%; height: 100%; object-fit: cover; }
  .profile-hero-shade { position: absolute; inset: 50% 0 0; z-index: -1; background: rgba(32, 7, 19, 0.48); }
  .profile-business-logo { position: absolute; top: 55px; left: 50%; display: grid; width: 99px; height: 99px; place-items: center; transform: translateX(-50%); overflow: hidden; border: 1px solid #d7ad58; border-radius: 50%; background: #490f24; }
  .profile-business-logo img { width: 100%; height: 100%; object-fit: cover; }
  .profile-business-monogram { display: grid; width: 100%; height: 100%; place-items: center; color: #d7ad58; font: 700 40px/1 "Barlow Condensed", "Arial Narrow", system-ui, sans-serif; }
  .profile-hero-copy { position: absolute; top: 166px; right: 18px; left: 18px; text-align: center; }
  .profile-category { margin: 0 0 2px; color: #d7ad58; font: 500 10px/1.4 "IBM Plex Mono", ui-monospace, monospace; text-transform: uppercase; }
  .profile-hero h1 { max-width: 100%; margin: 0; color: #f8f4eb; font: 700 65px/.9 "Barlow Condensed", "Arial Narrow", system-ui, sans-serif; overflow-wrap: anywhere; transform: scaleX(.68); }
  .profile-hero h1 span { display: block; white-space: nowrap; }
  .profile-hero h1 span:first-child { font-size: 80px; }
  .profile-hero h1 span:last-child { font-size: 65px; }
  .profile-tagline { max-width: 42ch; margin: 8px auto 0; color: #f8f4eb; font-size: 13px; }
  .profile-meta { position: absolute; right: 16px; bottom: 22px; left: 16px; display: grid; justify-items: center; gap: 4px; color: #f8f4eb; font-size: 12px; text-align: center; }
  .profile-meta-item { display: flex; min-width: 0; align-items: center; justify-content: center; gap: 4px; }
  .profile-meta-item img { width: 12px; height: 12px; flex: 0 0 12px; }
  .profile-rating { color: #f8f4eb; font-variant-numeric: tabular-nums; }
  .profile-contact-band { padding: 14px 18px; background: #d7ad58; }
  .profile-contact-button, .profile-menu-cta a { display: flex; min-height: 58px; align-items: center; justify-content: center; gap: 9px; padding: 12px 18px; border-radius: 12px; background: #491024; color: #f8f4ec; font-size: 17px; font-weight: 650; text-align: center; text-decoration: none; }
  .profile-contact-button:hover, .profile-menu-cta a:hover { background: #681a32; }
  .profile-actions-section { padding: 12px 18px 18px; background: #e7dac3; }
  .profile-actions { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .profile-action { display: flex; min-height: 58px; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 8px 5px; border-radius: 10px; background: #f8f4ec; color: #491024; font: 500 9px/1.3 "IBM Plex Mono", ui-monospace, monospace; text-align: center; text-decoration: none; text-transform: uppercase; overflow-wrap: anywhere; }
  .profile-action-icon { position: relative; display: block; width: 22px; height: 22px; flex: 0 0 22px; color: currentColor; }
  .profile-action-icon--phone::before { position: absolute; top: 2px; left: 7px; width: 8px; height: 17px; border: 2px solid currentColor; border-top-width: 4px; border-bottom-width: 4px; border-radius: 6px; content: ""; transform: rotate(-34deg); }
  .profile-action-icon--whatsapp::before { position: absolute; inset: 1px 2px 3px; border: 2px solid currentColor; border-radius: 50%; content: ""; }
  .profile-action-icon--whatsapp::after { position: absolute; bottom: 0; left: 3px; width: 6px; height: 6px; border-left: 2px solid currentColor; transform: skew(-26deg) rotate(-34deg); content: ""; }
  .profile-action-icon--location::before { position: absolute; top: 1px; left: 4px; width: 13px; height: 13px; border: 2px solid currentColor; border-radius: 50% 50% 50% 0; content: ""; transform: rotate(-45deg); }
  .profile-action-icon--location::after { position: absolute; top: 6px; left: 9px; width: 4px; height: 4px; border: 1.5px solid currentColor; border-radius: 50%; content: ""; }
  .profile-action-icon--review::before { position: absolute; inset: 0; content: "G"; font: 700 22px/22px system-ui, sans-serif; text-align: center; }
  .profile-action-icon--link::before, .profile-action-icon--link::after { position: absolute; top: 7px; width: 10px; height: 7px; border: 2px solid currentColor; border-radius: 6px; content: ""; transform: rotate(-36deg); }
  .profile-action-icon--link::before { left: 1px; }
  .profile-action-icon--link::after { right: 1px; }
  .profile-action-icon--person::before { position: absolute; top: 1px; left: 7px; width: 7px; height: 7px; border: 1.8px solid currentColor; border-radius: 50%; content: ""; }
  .profile-action-icon--person::after { position: absolute; right: 3px; bottom: 1px; left: 3px; height: 9px; border: 1.8px solid currentColor; border-radius: 9px 9px 3px 3px; content: ""; }
  .profile-action:hover { background: #fffaf1; }
  .profile-action[aria-disabled="true"] { opacity: .65; }
  .profile-actions-section h2, .profile-card-section h2, section[id] h2 { margin: 0 0 10px; color: #491024; font: 700 28px/1.1 "Barlow Condensed", "Arial Narrow", system-ui, sans-serif; }
  .profile-card-section, section[id] { padding: 22px 18px; background: #e7dac3; }
  .profile-card-section + .profile-card-section, section[id] + section[id], .profile-card-section + section[id] { border-top: 1px solid #cfbea1; }
  .profile-card-rail { margin: 0; padding: 0 0 10px !important; }
  .profile-card-rail__item article { position: relative; height: 226px; overflow: hidden; border-radius: 2px; background: #681a32; color: #f8f4eb; }
  .profile-card-rail__item img { width: 100%; height: 100%; object-fit: cover; }
  .profile-card-rail__item article > h3, .profile-card-rail__item article > p { position: relative; margin: 0; padding: 8px 12px; }
  .profile-card-rail__item article > h3 { font: 700 22px/1.1 "Barlow Condensed", "Arial Narrow", system-ui, sans-serif; }
  .profile-card-rail__item article > p { font-size: 12px; }
  .profile-card-rail__item article > p:last-child { padding-top: 12px; color: #d7ad58; }
  .profile-card-rail__item article:has(img) { display: flex; flex-direction: column; justify-content: flex-end; }
  .profile-card-rail__item article:has(img) > img { position: absolute; inset: 0; z-index: 0; }
  .profile-card-rail__item article:has(img) > h3, .profile-card-rail__item article:has(img) > p { z-index: 1; background: linear-gradient(180deg, #21091600, #210916ee); padding-top: 6px; }
  .profile-card-rail__item article:has(img) > p:first-of-type { margin-top: auto; }
  .profile-card-rail__item article:has(img) > p:last-child { background: #210916ee; }
  .profile-gallery { padding: 8px 0 10px; scroll-padding-inline: 18px; }
  .profile-gallery:focus-visible { outline-color: #d7ad58; }
  .profile-gallery figure { flex-basis: min(82vw, 394px); }
  .profile-gallery figure img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 2px; }
  .profile-content-testimonials { display: block; overflow-x: auto; scroll-snap-type: x mandatory; white-space: nowrap; }
  .testimonial { display: inline-flex; width: min(72vw, 249px); flex-direction: column; min-height: 168px; margin: 0; padding: 18px; background: #f8f4ec; color: #491024; scroll-snap-align: start; vertical-align: top; white-space: normal; }
  .testimonial blockquote { margin: 0; }
  .testimonial blockquote p { margin: 0 0 16px; font-size: 15px; }
  .testimonial figcaption { display: grid; gap: 2px; font-size: 11px; }
  .testimonial cite { font-style: normal; font-weight: 700; }
  .profile-contact-details { padding-bottom: 24px; }
  .profile-contact-details p { margin: 4px 0; }
  .profile-menu-cta { padding: 14px 18px; background: #d7ad58; }
  .profile-footer { padding: 22px 18px 105px; background: #491024; color: #f8f4eb; }
  .profile-footer-brand { display: block; margin-bottom: 14px; color: #d7ad58; font-size: 22px; font-weight: 700; }
  .profile-footer-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .profile-footer-actions a, .profile-footer-actions button { min-height: 44px; padding: 9px 12px; border: 1px solid #876078; border-radius: 4px; background: transparent; color: #f8f4eb; text-decoration: none; }
  .profile-footer-actions a:hover, .profile-footer-actions button:hover { background: #681a32; }
  .profile-footer-actions [role="status"] { flex-basis: 100%; min-height: 1.5em; color: #f0c864; font-size: 12px; }
  .business-views { position: fixed; z-index: 10; right: 50%; bottom: max(12px, env(safe-area-inset-bottom)); display: grid; grid-template-columns: repeat(3, 1fr); width: min(348px, calc(100vw - 36px)); gap: 4px; padding: 7px; transform: translateX(50%); border: 1px solid #e6d7bd; border-radius: 32px; background: #f8f4eb; box-shadow: 0 8px 28px #21091655; }
  .business-views button { display: grid; min-width: 0; min-height: 48px; place-items: center; padding: 6px 8px; border: 0; border-radius: 24px; background: transparent; color: #491024; }
  .business-views button[aria-pressed="true"] { background: #491024; color: #f8f4eb; }
  .business-view-icon { position: relative; display: block; width: 20px; height: 20px; }
  .business-view-icon--profile::before { position: absolute; top: 1px; left: 7px; width: 6px; height: 6px; border: 1.5px solid currentColor; border-radius: 50%; content: ""; }
  .business-view-icon--profile::after { position: absolute; right: 3px; bottom: 1px; left: 3px; height: 8px; border: 1.5px solid currentColor; border-radius: 8px 8px 3px 3px; content: ""; }
  .business-view-icon--catalog { background: linear-gradient(currentColor 0 0) 1px 1px / 7px 7px, linear-gradient(currentColor 0 0) 12px 1px / 7px 7px, linear-gradient(currentColor 0 0) 1px 12px / 7px 7px, linear-gradient(currentColor 0 0) 12px 12px / 7px 7px; background-repeat: no-repeat; }
  .business-view-icon--catalog::after { position: absolute; inset: 0; border: 1.5px solid currentColor; border-radius: 3px; content: ""; }
  .business-view-icon--cart::before { position: absolute; top: 3px; right: 3px; bottom: 2px; left: 3px; border: 1.5px solid currentColor; border-top: 0; border-radius: 2px 2px 4px 4px; content: ""; transform: perspective(16px) rotateX(-8deg); }
  .business-view-icon--cart::after { position: absolute; top: 1px; left: 8px; width: 5px; height: 6px; border: 1.5px solid currentColor; border-bottom: 0; border-radius: 5px 5px 0 0; content: ""; }
  .business-views [data-cart-count] { position: absolute; right: calc(50% - 37px); top: 1px; min-width: 17px; height: 17px; padding: 0 4px; border-radius: 9px; background: #d7ad58; color: #491024; font-size: 10px; font-variant-numeric: tabular-nums; }
  .business-views [data-cart-count]:not([hidden]) { display: grid; place-items: center; }
  .has-catalog:not(.js-enabled) .business-views { display: none; }
  #public-catalog-view[data-public-view-panel="catalog"], #public-cart-view[data-public-view-panel="cart"] { min-height: 100vh; padding: 0 0 288px; background: #e7dac3; color: #491024; }
  #public-cart-view[data-public-view-panel="cart"] { padding-right: 18px; padding-left: 18px; }
  html.has-catalog.js-enabled body > main { height: 100vh; height: 100dvh; min-height: 0; }
  /* Reserve the fixed 64px tab bar, its 12px offset, and a 12px content gap. */
  html.has-catalog.js-enabled #public-profile-view,
  html.has-catalog.js-enabled #public-catalog-view,
  html.has-catalog.js-enabled #public-cart-view {
    height: calc(100vh - 88px);
    height: calc(100dvh - 88px);
    height: calc(100dvh - max(12px, env(safe-area-inset-bottom, 0px)) - 64px - 12px);
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    scroll-padding-block: 12px;
  }
  [data-public-view-panel="cart"] h2 { margin: 24px 0 18px; font: 700 34px/1.05 "Barlow Condensed", "Arial Narrow", system-ui, sans-serif; }
  .catalog-intro { padding: 22px 18px 14px; background: #491024; color: #f8f4eb; }
  .catalog-breadcrumb { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 14px; color: #d7ad58; font: 500 10px/1.4 "IBM Plex Mono", ui-monospace, monospace; text-transform: uppercase; }
  .catalog-breadcrumb span:first-child { max-width: 28ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .catalog-intro h2 { max-width: 12ch; margin: 0 0 16px; color: #f8f4eb; font: 700 38px/1 "Barlow Condensed", "Arial Narrow", system-ui, sans-serif; }
  .catalog-search { display: flex; min-height: 48px; align-items: center; gap: 10px; padding: 0 14px; border-radius: 8px; background: #fffdfa; color: #491024; }
  .catalog-search::before { width: 14px; height: 14px; flex: 0 0 14px; border: 1.5px solid currentColor; border-radius: 50%; content: ""; }
  .catalog-search::after { width: 6px; height: 1.5px; margin: 12px 0 0 -18px; background: currentColor; content: ""; transform: rotate(45deg); transform-origin: left; }
  .catalog-search label { flex: 1; min-width: 0; }
  .catalog-search input { width: 100%; min-width: 0; min-height: 48px; padding: 8px 0; border: 0; outline: 0; background: transparent; color: #491024; font: inherit; }
  .catalog-search input::placeholder { color: #68565b; opacity: 1; }
  .catalog-filter { display: grid; width: 34px; height: 34px; flex: 0 0 34px; place-items: center; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #491024; }
  .catalog-filter:disabled { cursor: default; }
  .catalog-filter:not(:disabled):hover { background: #efe4d5; }
  .catalog-filter-glyph { position: relative; width: 18px; height: 16px; background: linear-gradient(currentColor 0 0) center 3px / 14px 1.5px, linear-gradient(currentColor 0 0) center 8px / 14px 1.5px, linear-gradient(currentColor 0 0) center 13px / 14px 1.5px; background-repeat: no-repeat; }
  .catalog-filter-glyph::before, .catalog-filter-glyph::after { position: absolute; top: 1px; left: 5px; width: 4px; height: 4px; border: 1.5px solid #491024; border-radius: 50%; background: #fffdfa; content: ""; }
  .catalog-filter-glyph::after { top: 6px; left: 11px; }
  .catalog-filter:disabled .catalog-filter-glyph::before { left: 11px; }
  .catalog-filter:disabled .catalog-filter-glyph::after { left: 5px; }
  .catalog-status { min-height: 1.5em; margin: 8px 0 0; color: #f8f4eb; font-size: 12px; }
  .catalog-status:empty { min-height: 0; margin: 0; }
  .catalog-offers { padding: 6px 18px 14px; background: #491024; color: #f8f4eb; }
  .catalog-offers .profile-card-section { padding: 10px 0 0; border: 0; background: transparent; }
  .catalog-offers .profile-card-section h2 { color: #f8f4eb; }
  .catalog-category-section, .catalog-product-section { padding: 20px 18px 16px; background: #e7dac3; }
  .catalog-section-heading { display: flex; min-height: 32px; align-items: baseline; justify-content: space-between; gap: 12px; }
  .catalog-section-heading h3 { margin: 0 0 12px; color: #491024; font: 700 25px/1.05 "Barlow Condensed", "Arial Narrow", system-ui, sans-serif; }
  .catalog-section-heading span { color: #68565b; font: 500 11px/1.3 "IBM Plex Mono", ui-monospace, monospace; font-variant-numeric: tabular-nums; }
  [data-catalog-categories] { display: flex; gap: 16px; overflow-x: auto; padding: 2px 1px 14px; scroll-snap-type: x proximity; scrollbar-width: thin; }
  .catalog-category { display: grid; flex: 0 0 56px; min-width: 56px; min-height: 80px; align-content: start; justify-items: center; gap: 7px; padding: 0; border: 0; border-radius: 0; background: transparent; color: #241b1c; text-align: center; scroll-snap-align: start; }
  .catalog-category img, .catalog-category--all::before { display: grid; width: 54px; height: 54px; place-items: center; border: 0; border-radius: 50%; background: #c8a674; object-fit: cover; }
  .catalog-category--all::before { background: #f8f4eb; color: #491024; content: "N"; font: 700 22px/1 "Barlow Condensed", "Instrument Sans", system-ui, sans-serif; }
  .catalog-category span { display: block; width: 70px; min-height: 1.25em; color: inherit; font-size: 11px; overflow-wrap: anywhere; }
  .catalog-category[aria-pressed="true"] img, .catalog-category[aria-pressed="true"]::before { outline: 2px solid #491024; outline-offset: 2px; }
  .catalog-category:focus-visible, .catalog-search input:focus-visible { outline: 3px solid #d7ad58; outline-offset: 2px; }
  [data-catalog-products] { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .catalog-product { position: relative; display: flex; min-width: 0; min-height: 220px; flex-direction: column; justify-content: flex-end; overflow: hidden; border-radius: 14px; background: #681a32; color: #f8f4ec; scroll-margin-block: 140px; }
  .catalog-product h3 { margin: 0; color: inherit; font: 700 17px/1.05 "Barlow Condensed", "Arial Narrow", system-ui, sans-serif; overflow-wrap: anywhere; }
  .catalog-product > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .catalog-product:has(> img)::after { position: absolute; inset: 42% 0 0; background: linear-gradient(180deg, #21091600 0%, #210916e8 70%); content: ""; pointer-events: none; }
  .catalog-product__body { position: relative; z-index: 1; display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr) 36px; gap: 6px 8px; align-items: end; padding: 12px; }
  .catalog-product__heading { display: flex; min-width: 0; grid-column: 1 / -1; align-items: baseline; justify-content: space-between; gap: 6px; }
  .catalog-product__description { grid-column: 1 / -1; margin: 0; color: #f8f4ec; font-size: 11px; line-height: 1.25; }
  .catalog-product__status { grid-column: 1 / -1; margin: 0; color: #f0c864; font-size: 10px; }
  .catalog-product__price { margin: 0; color: #f0c864; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .catalog-product label, .cart-line label { display: flex; min-width: 0; align-items: center; gap: 8px; font-size: 12px; }
  .catalog-product select, .catalog-product input, .cart-line input { min-width: 64px; min-height: 40px; padding: 7px; border: 1px solid #a99787; border-radius: 4px; background: #fff; color: #491024; }
  .catalog-product__option, .catalog-product__quantity { grid-column: 1 / -1; }
  .catalog-product__add, .cart-line button, [data-public-view-panel="cart"] [data-cart-prepare], [data-public-view-panel="cart"] [data-cart-whatsapp] { justify-self: start; min-height: 44px; padding: 9px 14px; border: 0; border-radius: 4px; background: #491024; color: #f8f4ec; font-weight: 650; cursor: pointer; }
  .catalog-product__add { display: grid; width: 36px; height: 36px; min-height: 36px; grid-column: 2; place-items: center; padding: 0; border-radius: 50%; background: #d7ad58; color: #491024; font-size: 24px; line-height: 1; }
  .catalog-product:not(:has(> img)) { min-height: 174px; background: #f8f4ec; color: #491024; }
  .catalog-product:not(:has(> img)) .catalog-product__description { color: #491024; }
  .catalog-product:not(:has(> img)) .catalog-product__add { background: #491024; color: #f8f4ec; }
  .catalog-product select { grid-column: 1 / -1; max-width: 100%; }
  .catalog-product__add:disabled, [data-public-view-panel="cart"] [data-cart-prepare]:disabled { opacity: .55; cursor: not-allowed; }
  .catalog-product__add:hover:not(:disabled) { background: #f0c864; }
  [data-public-view-panel="cart"] [data-cart-prepare]:hover:not(:disabled) { background: #681a32; }
  .catalog-empty { margin: 0; padding: 16px 0; color: #68565b; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; clip-path: inset(50%); }
  [data-public-view-panel="cart"] button:focus-visible, [data-public-view-panel="cart"] a:focus-visible, .business-views button:focus-visible, .catalog-product__add:focus-visible { outline: 3px solid #d7ad58; outline-offset: 2px; }
  .cart-line { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px 16px; padding: 14px 0; border-bottom: 1px solid #cfbea1; }
  .cart-line h3, .cart-line p { grid-column: 1 / -1; margin: 0; }
  .cart-line button { grid-column: 2; }
  .cart-message-preview { white-space: pre-wrap; overflow-wrap: anywhere; padding: 12px; background: #f8f4ec; color: #491024; }
  [data-public-view-panel="cart"] [data-cart-whatsapp]:not([hidden]) { display: inline-flex; align-items: center; margin-top: 8px; text-decoration: none; }
  figure { margin: 0; }
  img { display: block; max-width: 100%; height: auto; }
  ul { padding-inline-start: 20px; }
  .profile-actions-section + section[id] { padding-top: 22px; }
  @media (max-width: 560px) {
    body > main { width: 100%; }
    .profile-hero { min-height: 467px; }
    .profile-card-rail__item { flex-basis: min(86%, 22rem) !important; }
    .profile-footer { padding-bottom: 132px; }
    .catalog-intro h2 { max-width: 11ch; font-size: 36px; }
    [data-catalog-products] { gap: 9px; }
    .catalog-product { min-height: 220px; }
    .catalog-product__body { padding: 10px; }
  }
  @media (max-width: 380px) { .profile-hero h1 { transform: scaleX(.62); } }
  @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
`;
