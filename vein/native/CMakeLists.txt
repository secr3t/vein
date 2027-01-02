cmake_minimum_required(VERSION 3.20)
project(vein_native LANGUAGES C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_CXX_STANDARD 20)

if(APPLE)
  enable_language(OBJC)
  add_library(vein_native STATIC macos/vein_macos.m)
  target_link_libraries(vein_native PRIVATE
    "-framework Cocoa"
    "-framework WebKit"
    "-framework UserNotifications"
    "-framework Security"
    "-framework LocalAuthentication"
    "-framework CoreLocation"
  )
elseif(WIN32)
  add_library(vein_native STATIC windows/vein_windows.cpp)
  target_link_libraries(vein_native PRIVATE user32 shell32 ole32 uuid advapi32)
  if(DEFINED WEBVIEW2_SDK_DIR)
    target_include_directories(vein_native PRIVATE "${WEBVIEW2_SDK_DIR}/build/native/include")
    target_link_libraries(vein_native PRIVATE "${WEBVIEW2_SDK_DIR}/build/native/x64/WebView2LoaderStatic.lib")
  endif()
else()
  find_package(PkgConfig REQUIRED)
  pkg_check_modules(GTK3 REQUIRED gtk+-3.0)
  pkg_check_modules(WEBKIT REQUIRED webkit2gtk-4.1)
  add_library(vein_native STATIC linux/vein_linux.c)
  target_include_directories(vein_native PRIVATE ${GTK3_INCLUDE_DIRS} ${WEBKIT_INCLUDE_DIRS})
  target_link_libraries(vein_native PRIVATE ${GTK3_LIBRARIES} ${WEBKIT_LIBRARIES})
endif()

target_include_directories(vein_native PUBLIC include)
