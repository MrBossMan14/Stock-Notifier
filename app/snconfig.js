// Firebase web config for Stock Notifier sign-in. These values are public by design (they identify the
// project, they are not passwords); the database rules only let each signed-in user read their own data.
window.SN_FIREBASE = null;

// Push notifications when the app is closed (public keys only; the private keys live in a private GitHub setting).
window.SN_PUSH = {"vapid": "BPjc0YSyX469JaeztNCGjc92i43agDdy5gxm3vCgPoHKPWh5VkNLbykyyp8v_i6WRtw8mCWwfswdCagiQJTRrWY", "rsa": "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAuoat9pIDj/7uXR1riDp/6S6/mFr31WGo3YqMdPQbRcfVNcebHQhU34HkDo0w7EAUzb93d0mRFlkLp4AgQN5/XLQ1/GSp4szAC20cMc/OugutRsczXpXh6UoJnsS49NBw6+or1LbjEJgdRz+aobhpJbdmwH1IfwDhMPjAnAd9xV3NnRKFQqvh1cgqqgsUWOgEej+4fDG2yc1bzkUIKRLa/6flnMM1JgetCzcCq0U4KFIuF0dWwVnbPmO/ed+AZ4OASVC3KXnu+BeEQFfMauggpkhSk7b0AhWqdj57wY8C3UjxndZPKv0ycH8WcGEHQxPwHR6Yf0FXOIjGkZoRJt9N1QIDAQAB", "mailbox": "https://ntfy.sh/sn-mailbox-f3d8299bedeac959"};
