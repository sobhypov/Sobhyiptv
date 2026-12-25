# SobhyIPTV as its own Samsung TV app

This folder makes SobhyIPTV a normal TV app with its own icon (no TizenBrew needed).
The installed app always opens the newest SobhyIPTV from this GitHub repository, so a new
version arrives without installing again. Without internet it uses the copy inside the app.

## Build
    sh tizen/build.sh          # makes dist/SobhyIPTV (unsigned)

## Sign and install (Tizen Studio CLI, on a PC on the same network as the TV)
1. Tizen Studio with the "Samsung TV Extensions" and "Samsung Certificate Extension" packages.
2. Certificate Manager: create a Samsung certificate profile (author + distributor) with your
   Samsung account; add the TV's DUID to the distributor certificate.
3. TV: Apps, type 12345, Developer mode ON, Host PC IP = this PC's IP, restart the TV.
4. Commands:

        sdb connect <TV IP>
        tizen package -t wgt -s <profile name> -- dist/SobhyIPTV
        tizen install -n SobhyIPTV.wgt -t <device name from "sdb devices"> -- dist/SobhyIPTV

The app keeps its own settings, separate from the TizenBrew copy, so enter the subscription
once (the phone page works too).
