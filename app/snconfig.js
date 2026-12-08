// Firebase web config for Stock Notifier sign-in. These values are public by design (they identify the
// project, they are not passwords); the database rules only let each signed-in user read their own data.
window.SN_FIREBASE = null;

// Push notifications when the app is closed (public keys only; the private keys live in a private GitHub setting).
window.SN_PUSH = {"vapid": "BK3mW5ypAimjQAfnP3nqCeTaaG46wlsERdB-dMFrEpO2HzuaJ1Y_4cOx4q9vBmsIIbjjJX0AF4njuxmRIFbtc9E", "rsa": "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAnbPVo42dbFDVE9j6T4m6H8qmeV3usKE3z1duGkAfcINRKEAIOLoAVyEJT4Af/OxIhY5IZvP6ZW2aoDP08uHUHUDA0MCDAjKXGYjBRugolI3IRDO2PX1Gwm3L3751KXdEUBmtODpCUNpnOdbyqIjlULxcHNhupNS0JHX03hVHNnqr25XvY6hSGX9cBN++xeXVqh+viGtpCrhIShfshysxWvD5QJplm3aQaUzj8VBsxT8oJF6ZZnt9RqxP6svj6l9Eznw7Ar8z/fnGbeeCq1ahC1Krun3aO1+cnVSL1ynEyPnmX9W3N/zLLp+Rw55gQezpnBIG61ZbC6Hxk5dTN8oH4QIDAQAB", "mailbox": "https://ntfy.sh/sn-mailbox-841f2b06e0b56f70"};
