#!/usr/bin/env bash
set -euo pipefail

work=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/pric-ios.XXXXXXXX")
output="${RUNNER_TEMP:-$work}/PRIC-unsigned.ipa"
xcodebuild -version
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath "$work/DerivedData" \
  CODE_SIGN_IDENTITY="" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build

app="$work/DerivedData/Build/Products/Release-iphoneos/App.app"
plist="$app/Info.plist"
test "$(plutil -extract CFBundleIdentifier raw "$plist")" = 'com.yeonsik.pricetracker'
test "$(plutil -extract CFBundleDisplayName raw "$plist")" = 'PRIC'
test -x "$app/$(plutil -extract CFBundleExecutable raw "$plist")"
test -s "$app/public/index.html"
test ! -e "$app/embedded.mobileprovision"
mkdir -p "$work/Payload"
ditto "$app" "$work/Payload/App.app"
ditto -c -k --keepParent "$work/Payload" "$output"
unzip -tq "$output"
shasum -a 256 "$output"
