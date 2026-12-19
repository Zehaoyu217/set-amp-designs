import math
# ---------- tube models (3/2-power law fitted to datasheet points) ----------
def fit_k(mu, Va, Vg, Ia):
    return Ia / (Vg + Va/mu)**1.5
def bias_for(mu, k, Va, Ia):
    x = (Ia/k)**(2/3); return x - Va/mu
def ra_at(mu, k, Va, Vg):
    x = Vg + Va/mu
    gm = 1.5*k*math.sqrt(x)          # mA/V
    return mu/gm*1000, gm            # ohm, mA/V

# 45: RCA 180V/-31.5/31mA and 250V/-50/34mA, mu 3.5
mu45=3.5; k45=(fit_k(mu45,180,-31.5,31)+fit_k(mu45,250,-50,34))/2
Va45=250; Ia45=30.0
Vg45=bias_for(mu45,k45,Va45,Ia45); ra45,gm45=ra_at(mu45,k45,Va45,Vg45)
print(f"45  @ {Va45} V {Ia45} mA: Vg={Vg45:.1f} V ra={ra45:.0f} gm={gm45:.2f} Pa={Va45*Ia45/1000:.1f} W Rk={-Vg45/Ia45*1000:.0f} ohm (P {(-Vg45)*Ia45/1000:.2f} W)")
# check vs RCA ra 1610 at 34 mA
print("   check ra@250/-50:", round(ra_at(mu45,k45,250,-50)[0]))

# 46 (class A, G2 to plate): 250 V -33 V 22 mA, mu 5.6, ra 2380
mu46=5.6; k46=fit_k(mu46,250,-33,22); ra46,gm46=ra_at(mu46,k46,250,-33)
print(f"46  @ 250 V 22 mA: Vg=-33 ra(model)={ra46:.0f} (data 2380)")

# C3g triode: mu 41, data points 200V/-3V/17mA and 170V/-2.4V/14mA
muC=41; kC=(fit_k(muC,200,-3,17)+fit_k(muC,170,-2.4,14))/2
for Va,Ia in [(180,13),(200,13),(180,15)]:
    Vg=bias_for(muC,kC,Va,Ia); r,g=ra_at(muC,kC,Va,Vg)
    print(f"C3g @ {Va} V {Ia} mA: Vg={Vg:.2f} V ra(model)={r:.0f} gm={g:.1f} Pa={Va*Ia/1000:.2f} W  Rk={-Vg/Ia*1000:.0f}")
VaC=180; IaC=13; VgC=bias_for(muC,kC,VaC,IaC)
raC=2300  # jacmusic/TFK typical triode-connected Ri; use datasheet value

# D3a triode: mu ~75, gm ~37 mA/V -> ra ~2.0k ; typical 160 V 20 mA ~ -1.6 V
muD=75; raD=2000; VgD=-1.6

# ---------- transformers ----------
nIT=3.5            # LL1692A/18mA Alt Q, 3.5:1 step-down
nOPT=12.0          # LL2765 connection A, 4k6:32R
Rp=250.0; Rs=0.9   # OPT copper (estimates, primary series / secondary)
Rit_load=15e3      # IT secondary damping resistor
Zg=38.0            # Grado SR325x / HP100SE nominal
RL=Zg*nOPT**2

def chain(mu_d, ra_d, mu_o, ra_o, nit=nIT, nopt=nOPT, Z=Zg):
    RLp = Z*nopt**2
    Rrefl = Rit_load*nit**2
    A1 = mu_d*Rrefl/(Rrefl+ra_d)/nit                    # driver plate -> output grid
    A2 = mu_o*RLp/(RLp+ra_o+Rp)                         # output grid -> plate
    A2s = A2/nopt * Z/(Z+Rs)                            # -> phones
    Zout = (ra_o+Rp)/nopt**2 + Rs
    return A1, A2, A2s, A1*A2s, Zout, RLp
A1,A2,A2s,G,Zout,RLp=chain(muC,raC,mu45,ra45)
print(f"\nC3g+45: C3g stage {A1*nIT:.1f}x, IT -> 45 grid {A1:.2f}x, 45 stage {A2:.2f}x, grid->phones {A2s:.3f}x, overall {G:.2f}x = {20*math.log10(G):+.1f} dB, Zout {Zout:.1f} ohm, 45 load {RLp:.0f} ohm")

# levels with SR325x: 99.8 dB SPL / mW, 38 ohm
sens=99.8
def spl(V, Z=Zg): return sens+10*math.log10(V*V/Z*1000)
def V_for_spl(L, Z=Zg): return math.sqrt(10**((L-sens)/10)/1000*Z)
v100=V_for_spl(100); print(f"100 dB SPL peak on SR325x needs {v100*1000:.0f} mV at the jack")
print(f"DAC level for that: {v100/G*1000:.0f} mV -> DX9D volume {20*math.log10(v100/G/2):.1f} dB re 2 V")
clipC=-VgC/math.sqrt(2)*0.95
print(f"C3g bias {VgC:.2f} V -> grid current starts near {clipC:.2f} V rms in")
print(f"Full scale 2 V in -> {2*G:.2f} V at jack = {spl(2*G):.0f} dB SPL (SR325x) [only with DX9D at max]")
# 45 capability
Vg_pk=0.85*(-Vg45)          # usable peak swing
Vpl_pk=Vg_pk*A2; Vph=Vpl_pk/math.sqrt(2)/nOPT
print(f"45 clean swing ~{Vg_pk:.0f} V pk grid -> {Vpl_pk:.0f} V pk plate -> {Vph:.1f} V rms at jack = {Vph**2/Zg*1000:.0f} mW into 38 ohm")
# distortion estimate at 100 dB SPL peaks (3/2 law, load-line corrected)
vg=v100/A2s*math.sqrt(2); x0=Vg45+Va45/mu45
h2=0.125*vg/x0*(ra45+Rp)/(ra45+Rp+RLp)*1.0
print(f"45 grid at 100 dB SPL: {vg:.2f} V pk; H2 rough {h2*100:.2f} %")
# OPT LF corner, LL2765/30mA 64 H
Lp=64.0; Rsrc=1/(1/(ra45+Rp)+1/RLp)
print(f"OPT LF -3 dB ~ {Rsrc/(2*math.pi*Lp):.1f} Hz")
# hum: B+ ripple at 45 -> jack
k_bp=RLp/(RLp+ra45+Rp)/nOPT
print(f"45 B+ ripple to jack: x{k_bp:.3f}; for 5 uV at jack ripple < {5e-6/k_bp*1e6:.0f} uV")
# driver B+ ripple -> jack (ripple across IT primary ~ Zp/(Zp+ra), Zp(120Hz, ~60H) )
Zp=2*math.pi*120*60
kd=Zp/(Zp+raC)/nIT*A2s
print(f"driver B+ ripple to jack: x{kd:.3f}; for 2 uV at jack ripple < {2e-6/kd*1e6:.0f} uV")
# supply ripple estimates
Iload=0.120  # B+ current (2x30 + 2x13 + bleed 4)= 90; size for 120
f=120
C1=22e-6; Vpp=Iload*0.75/(f*C1); print(f"C1 22uF ripple ~{Vpp:.1f} Vpp")
def lc_att(L,C,f=120): w=2*math.pi*f; return 1/(w*w*L*C-1)
r1=Vpp/2.8*lc_att(10,100e-6); r2=r1*lc_att(10,100e-6)
print(f"after LC1 ~{r1*1e3:.1f} mV rms, after LC2 ~{r2*1e6:.1f} uV rms")
# driver RC
Rd=(310-(VaC-VgC)- IaC*0.45 - 0)/ (IaC/1000)
print(f"driver dropper for {VaC} V plate: {(310-(VaC-VgC+6))/IaC*1000:.0f} ohm, P={(310-(VaC-VgC+6))*IaC/1000:.2f} W")
att=1/(2*math.pi*120*9100*100e-6); print(f"RC 9.1k/100uF at 120 Hz: x{att:.4f} ({20*math.log10(att):.0f} dB)")
print(f"\nB+ budget: 2x45 {2*Ia45} + 2xC3g {2*IaC} + bleed 4 = {2*Ia45+2*IaC+4} mA; B+ at OPT ~ {Va45-Vg45+Ia45/1000*Rp:.0f} V")

# ---------- alternatives table ----------
print("\nCombos (IT 3.5:1, OPT 12:1, Grado 38 ohm):")
for name,(md,rd,vgd) in {"C3g":(muC,raC,VgC),"D3a":(muD,raD,VgD)}.items():
    for oname,(mo,ro) in {"45":(mu45,ra45),"46":(mu46,2380)}.items():
        A1,A2,A2s,G,Zo,RLp=chain(md,rd,mo,ro)
        clip=-vgd/math.sqrt(2)*0.95
        v100=V_for_spl(100)
        print(f"  {name}+{oname}: overall {G:.2f}x ({20*math.log10(G):+.1f} dB)  Zout {Zo:.1f}  in-clip {clip:.2f} Vrms  DX9D vol for 100 dB pk {20*math.log10(v100/G/2):.0f} dB  2V->{spl(min(2*G, 99)):.0f} dB SPL")
# with 1.78:1 IT (LL1660) for reference
A1,A2,A2s,G,Zo,RLp=chain(muC,raC,mu45,ra45,nit=4/2.25)
print(f"  C3g+45 with LL1660 1.78:1: {G:.2f}x")
