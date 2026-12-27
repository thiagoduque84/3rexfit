"""Copia o Node e so as bibliotecas que ele usa. O Android so extrai arquivos lib*.so, entao libssl.so.3 vira libduda_ssl_3.so, e quem a usa passa a procurar o nome novo."""
import os, re, shutil, subprocess, sys
usr, dest = sys.argv[1:]
PATCHELF = os.environ.get('PATCHELF', 'patchelf')
roda = lambda *a: subprocess.run([PATCHELF, *a], check=True, capture_output=True, text=True).stdout.split()
novo = lambda n: 'libduda_' + re.sub(r'\W', '_', re.sub(r'^lib|\.so', '', n)) + '.so'
DO_ANDROID = {'libc.so', 'libm.so', 'libdl.so', 'liblog.so'}
feitas, fila = set(), [('bin/node', 'libduda_node.so')]
while fila:
    orig, nome = fila.pop()
    if nome in feitas: continue
    feitas.add(nome); alvo = os.path.join(dest, nome)
    shutil.copyfile(os.path.realpath(os.path.join(usr, orig)), alvo); os.chmod(alvo, 0o755)
    args = [] if orig == 'bin/node' else ['--set-soname', nome]
    for n in roda('--print-needed', alvo):
        if n in DO_ANDROID: continue
        if not os.path.exists(os.path.join(usr, 'lib', n)): sys.exit(f'falta {n}, pedida por {orig}')
        args += ['--replace-needed', n, novo(n)]; fila.append(('lib/' + n, novo(n)))
    roda('--remove-rpath', alvo)
    if args: roda('--page-size', '16384', *args, alvo)
print(sorted(feitas))
