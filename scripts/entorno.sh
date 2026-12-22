# Prepara la compilación con el toolchain GNU: source scripts/entorno.sh
# El enlazador no admite espacios en las rutas, y las carpetas de usuario suelen llevarlos: por eso todo pasa por C:\Users\Public.
# C:\Users\Public\mingw64 es una copia de la carpeta mingw64 de WinLibs (winget install BrechtSanders.WinLibs.POSIX.UCRT).
# En esa copia se aparta x86_64-w64-mingw32/lib/default-manifest.o: choca con el manifiesto de la aplicación.
export PATH="$HOME/.cargo/bin:/c/Users/Public/mingw64/bin:$PATH"
export CARGO_TARGET_DIR="C:/Users/Public/publicador-target"
# El ejecutable que se reparte no debe llevar dentro la ruta de esta carpeta de usuario.
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$(cygpath -w "$HOME")=~"
