"""One line per measure from judge.sh's output: judge.sh RUN.pt > f; verdict.py f"""
import re, sys
s = open(sys.argv[1]).read(); f = lambda p: [float(x) for x in re.findall(p, s)]
print('falls', re.findall(r'R2 (\d+)/20', s), 'in 12 s', re.findall(r'in 12 s (\d+)', s), 'steps', [int(x) for x in f(r'(\d+) steps/min')], '\nstop', f(r'into a stop ([\d.]+)'), 'lean', [int(x) for x in f(r'leans (-?\d+)')], 'hands', f(r'hand ([\d.]+)'), 'peak', f(r'peak ([\d.]+)'))
