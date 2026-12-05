// ══════════════════════════════════════════════════════════════
// flexion-view.js — Módulo de Flexión FEM (parte 3 de 3): vistas + IO
// Gráficas, diagramas canvas, visor de sección, fInit, guardar/cargar/
// compartir y export. Depende de flexion-model.js y flexion-solve.js.
// ══════════════════════════════════════════════════════════════
// ── FLEXION CHARTS ─────────────────────────────────────────────
function fMkChart(id, labels, data, color, yLbl, stepped, dec, reverseY = false, tension = 0.35, includeZero = false) {
  if (fCharts[id]) fCharts[id].destroy();
  dec = dec !== undefined ? dec : 3;
  const n = data.length;
  if (!n) return;

  let maxIdx=0, minIdx=0;
  for(let i=1;i<n;i++){if(data[i]>data[maxIdx])maxIdx=i;if(data[i]<data[minIdx])minIdx=i;}

  const threshold = Math.max(...data.map(Math.abs))*0.001;
  const annotations = {};
  const added = new Set();
  [[maxIdx,'center',true],[minIdx,'center',false],[0,'center',data[0]>=0],[n-1,'center',data[n-1]>=0]].forEach(([idx,pos,up],ci)=>{
    if(added.has(idx))return;
    let tooClose=false;
    for(const ai of added){if(Math.abs(ai-idx)<Math.floor(n/8)){tooClose=true;break;}}
    if(tooClose&&ci!==0)return;
    added.add(idx);
    const val=data[idx];
    if(Math.abs(val)<threshold&&threshold>0)return;
    annotations['pt'+idx]={type:'point',xValue:labels[idx],yValue:val,radius:4,backgroundColor:color,borderColor:'#0d0d0d',borderWidth:2,
      label:{display:true,content:fmtVal(val,dec)+' '+yLbl,position:pos,backgroundColor:'#1b1b1b',borderColor:color+'60',borderWidth:1,borderRadius:3,color,font:{family:'DM Mono,monospace',size:10},padding:{x:5,y:3},xAdjust:0,yAdjust:up?-18:18}};
  });

  const hasNeg=data.some(v=>v<-threshold), hasPos=data.some(v=>v>threshold);
  if(hasNeg&&hasPos) annotations['zero']={type:'line',yMin:0,yMax:0,borderColor:'rgba(255,255,255,0.08)',borderWidth:1,borderDash:[4,3]};

  const selIdx = fSelectedPoints[id];
  if(selIdx!==undefined&&selIdx>=0&&selIdx<data.length){
    annotations['selLine']={type:'line',xMin:labels[selIdx],xMax:labels[selIdx],borderColor:color,borderWidth:1,borderDash:[3,3]};
    annotations['selPt']={type:'point',xValue:labels[selIdx],yValue:data[selIdx],radius:5,backgroundColor:'#ffffff',borderColor:color,borderWidth:2};
    annotations['selLbl']={type:'label',xValue:labels[selIdx],yValue:data[selIdx],backgroundColor:'#111',borderColor:color,borderWidth:1,color:'#f1eee8',borderRadius:6,padding:6,
      content:[`x = ${parseFloat(labels[selIdx]).toFixed(4)} m`,`y = ${fmtVal(data[selIdx],dec)} ${yLbl}`],font:{family:'DM Mono,monospace',size:10},position:{x:'start',y:'top'},xAdjust:10,yAdjust:-10};
  }

  const yMin=Math.min(...data),yMax=Math.max(...data),yMid=(yMin+yMax)/2;
  const yAbs=Math.max(Math.abs(yMid),Math.abs(yMax),Math.abs(yMin));
  const relRange=yAbs>1e-30?(yMax-yMin)/yAbs:0;
  const yConfig={grid:{color:'rgba(255,255,255,0.03)'},ticks:{color:'#505048',font:{family:'DM Mono,monospace',size:10},maxTicksLimit:5}};
  if(relRange<0.001&&yAbs>1e-30){const span=Math.max(yAbs*0.05,1e-6);yConfig.min=yMid-span;yConfig.max=yMid+span;yConfig.ticks.callback=v=>parseFloat(v.toPrecision(6));}
  if(reverseY) yConfig.reverse = true;
  if(includeZero){
    yConfig.min = Math.min(0, yMin);   // hard floor at 0
    delete yConfig.max;                // cancel narrow-range zoom ceiling
    yConfig.suggestedMax = yMax > 0 ? yMax * 1.15 : 0;
  }

  const chart = new Chart(document.getElementById(id), {
    type:'line',
    data:{datasets:[{data:labels.map((x,i)=>({x:+x,y:data[i]})),borderColor:color,backgroundColor:color+'14',fill:true,tension:stepped?0:tension,pointRadius:0,pointHoverRadius:4,pointHitRadius:12,borderWidth:1.5,stepped:stepped||false}]},
    options:{responsive:true,maintainAspectRatio:false,animation:{duration:280},interaction:{mode:'nearest',intersect:false},
      onClick:(evt,elements,ci)=>{
        // Wrapped so a redraw error can't bubble through the Chart.js CDN bundle
        // (where the browser would mask it as an opaque "Script error.").
        try {
          const pts=ci.getElementsAtEventForMode(evt,'nearest',{intersect:false},true);
          if(pts.length){
            fSelectedPoints[id]=pts[0].index;
            fLastClickedChart = id;
            setTimeout(() => {
              try { fMkChart(id,labels,data,color,yLbl,stepped,dec,reverseY,tension,includeZero); drawBeamDiagram(); }
              catch(err) { console.error('Error al redibujar la gráfica de flexión:', err); }
            }, 0);
          }
        } catch(err) { console.error('Error en click de gráfica de flexión:', err); }
      },
      onHover:(event,active,ci)=>{ci.canvas.style.cursor=active.length?'crosshair':'default';},
      plugins:{legend:{display:false},annotation:{annotations},
        tooltip:{enabled:true,backgroundColor:'#1b1b1b',borderColor:'rgba(255,255,255,0.07)',borderWidth:1,titleColor:'#8c8880',bodyColor:'#ede9e3',
          titleFont:{family:'DM Mono',size:10},bodyFont:{family:'DM Mono',size:12},
          callbacks:{title:items=>`x = ${items[0].parsed.x.toFixed(4)} m`,label:c=>`y = ${fmtVal(c.parsed.y,dec)} ${yLbl}`}}},
      scales:{x:{type:'linear',min:+labels[0],max:+labels[labels.length-1],grid:{color:'rgba(255,255,255,0.03)'},ticks:{color:'#505048',font:{family:'DM Mono,monospace',size:10},maxTicksLimit:6,callback:v=>(+v).toFixed(3)}},y:yConfig}
    }
  });
  fCharts[id] = chart;
}

// ── BEAM DIAGRAM CANVAS ────────────────────────────────────────
function drawBeamDiagram() {
  const cvs = document.getElementById('cvBeam');
  if (!cvs) return;
  const W = (cvs.parentElement ? cvs.parentElement.clientWidth : 600) || 600;
  const H = 160;
  cvs.width = W; cvs.height = H;
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0,0,W,H);

  const L = fGetL() || 1;
  const PAD = 40;
  const bY = H/2 + 8;   // shifted down slightly for room above
  const bH = 20;
  const bX1 = PAD, bX2 = W - PAD;
  const bW = bX2 - bX1;
  const toX = x => bX1 + (x/L)*bW;

  // Draw beam body
  if (!fSegs.length) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(bX1, bY - bH/2, bW, bH);
  } else {
    const pal = ['#60b8f5','#f5c842','#50d4b8','#f0a060','#b090f5','#f07070'];
    fSegs.forEach((s,i) => {
      const x1 = toX(s.xa), x2 = toX(s.xb);
      const col = pal[i%pal.length];
      ctx.fillStyle = col+'28';
      ctx.fillRect(x1, bY-bH/2, x2-x1, bH);
      ctx.strokeStyle = col+'80';
      ctx.lineWidth=1;
      ctx.strokeRect(x1, bY-bH/2, x2-x1, bH);
    });
  }

  // Supports (BC)
  // Pin support: upward-pointing triangle △ sitting on the beam
  function drawPinSupport(x) {
    const tip = bY + bH/2;       // triangle tip touches bottom of beam
    const base = tip + 16;       // base of triangle below beam
    const hw = 10;               // half-width of base

    // Filled triangle
    ctx.beginPath();
    ctx.moveTo(x, tip);
    ctx.lineTo(x - hw, base);
    ctx.lineTo(x + hw, base);
    ctx.closePath();
    ctx.fillStyle = 'rgba(96,184,245,0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(96,184,245,0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Base line under triangle
    ctx.beginPath();
    ctx.moveTo(x - hw - 3, base + 2);
    ctx.lineTo(x + hw + 3, base + 2);
    ctx.strokeStyle = 'rgba(96,184,245,0.50)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function drawFixedSupport(x, side) {
    const w = 9, hh = bH + 14;
    const rx = side === 'left' ? x - w : x;
    ctx.fillStyle = 'rgba(96,184,245,0.18)';
    ctx.fillRect(rx, bY - hh/2, w, hh);
    ctx.strokeStyle = 'rgba(96,184,245,0.85)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rx, bY - hh/2, w, hh);
    // hatching lines
    ctx.strokeStyle = 'rgba(96,184,245,0.35)';
    ctx.lineWidth = 1;
    const step = 5;
    for (let yy = bY - hh/2 + step; yy < bY + hh/2; yy += step) {
      const dx = side === 'left' ? -5 : 5;
      ctx.beginPath();
      ctx.moveTo(side === 'left' ? rx : rx + w, yy);
      ctx.lineTo(side === 'left' ? rx - dx : rx + w + dx, yy + 4);
      ctx.stroke();
    }
  }


// Empotrado en posición intermedia: placa horizontal con rayas debajo
  function drawFixedSupportBelow(x) {
    const tip  = bY + bH / 2;
    const base = tip + 14;
    const hw   = 14;
    ctx.strokeStyle = 'rgba(96,184,245,0.85)';
    ctx.lineWidth   = 1.8;
    ctx.beginPath(); ctx.moveTo(x, tip); ctx.lineTo(x, base); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - hw, base); ctx.lineTo(x + hw, base); ctx.stroke();
    ctx.strokeStyle = 'rgba(96,184,245,0.35)';
    ctx.lineWidth = 1;
    for (let xx = x - hw; xx <= x + hw + 1; xx += 5) {
      ctx.beginPath(); ctx.moveTo(xx, base); ctx.lineTo(xx - 4, base + 5); ctx.stroke();
    }
  }

  // Deslizadera: guías horizontales a los lados + pared con rayas
  function drawGuideSupport(x) {
    const rail = 5;
    const hw   = 11;
    const yTop = bY - bH / 2 - rail;
    const yBot = bY + bH / 2 + rail;
    ctx.strokeStyle = 'rgba(96,184,245,0.55)';
    ctx.lineWidth   = 1.5;
    ctx.beginPath(); ctx.moveTo(x - hw, yTop); ctx.lineTo(x + hw, yTop); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - hw, yBot); ctx.lineTo(x + hw, yBot); ctx.stroke();
    const wx = x + hw + 3;
    ctx.strokeStyle = 'rgba(96,184,245,0.85)';
    ctx.lineWidth   = 2;
    ctx.beginPath(); ctx.moveTo(wx, yTop - 4); ctx.lineTo(wx, yBot + 4); ctx.stroke();
    ctx.strokeStyle = 'rgba(96,184,245,0.35)';
    ctx.lineWidth = 1;
    for (let yy = yTop - 2; yy <= yBot + 5; yy += 5) {
      ctx.beginPath(); ctx.moveTo(wx, yy); ctx.lineTo(wx + 5, yy - 4); ctx.stroke();
    }
  }

  // Resorte vertical: zigzag naranja bajando desde el nodo
  function drawSpringV(x) {
    const tip  = bY + bH / 2;
    const nCoil = 4, coilH = 4, coilW = 6;
    ctx.strokeStyle = 'rgba(240,160,96,0.90)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, tip);
    ctx.lineTo(x, tip + 3); // short stem
    let yy = tip + 3;
    for (let i = 0; i < nCoil * 2; i++) {
      yy += coilH;
      ctx.lineTo(x + (i % 2 === 0 ? coilW : -coilW), yy);
    }
    ctx.lineTo(x, yy + 3); // bottom stem
    ctx.stroke();
    // ground line
    const gY = yy + 3, hw = 8;
    ctx.beginPath(); ctx.moveTo(x - hw, gY); ctx.lineTo(x + hw, gY); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,160,96,0.35)';
    ctx.lineWidth = 1;
    for (let xx = x - hw; xx <= x + hw; xx += 4) {
      ctx.beginPath(); ctx.moveTo(xx, gY); ctx.lineTo(xx - 3, gY + 5); ctx.stroke();
    }
  }

  // Dibuja el símbolo clásico de resorte rotacional (círculo + espiral interior)
  // yConnect = coordenada Y donde la viga/apoyo conecta con el resorte (arriba del círculo)
  // Retorna la Y inferior del círculo
  function drawRotCoil(x, yConnect) {
    const r = 6;
    const cy = yConnect + r; // centro del círculo
    ctx.strokeStyle = 'rgba(240,160,96,0.90)';
    ctx.lineWidth = 1.5;
    // Círculo exterior
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // Espiral interior (sentido antihorario, radio decreciente)
    ctx.beginPath();
    const steps = 90, nTurns = 1.8;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = -Math.PI / 2 + t * nTurns * Math.PI * 2;
      const rr = (r - 1.5) * (1 - t * 0.5);
      const px2 = x + rr * Math.cos(angle);
      const py2 = cy + rr * Math.sin(angle);
      if (i === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
    }
    ctx.stroke();
    return cy + r; // Y inferior del círculo
  }

  // Rodillo: triángulo + círculos en la base (solo restringe V)
  function drawRollerSupport(x) {
    const tip  = bY + bH / 2;
    const base = tip + 16;
    const hw   = 10;
    ctx.beginPath();
    ctx.moveTo(x, tip);
    ctx.lineTo(x - hw, base);
    ctx.lineTo(x + hw, base);
    ctx.closePath();
    ctx.fillStyle = 'rgba(96,184,245,0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(96,184,245,0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Círculos pequeños (rodillos)
    const r  = 3;
    const cy = base + r + 2;
    [-6, 0, 6].forEach(dx => {
      ctx.beginPath();
      ctx.arc(x + dx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(96,184,245,0.85)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });
    // Línea de suelo bajo los rodillos
    ctx.beginPath();
    ctx.moveTo(x - hw - 3, cy + r + 2);
    ctx.lineTo(x + hw + 3, cy + r + 2);
    ctx.strokeStyle = 'rgba(96,184,245,0.50)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Triángulo de apoyo simple con punta en yTip (permite colocarlo debajo del resorte)
  function drawPinFromY(x, yTip) {
    const base = yTip + 14, hw = 10;
    ctx.fillStyle = 'rgba(96,184,245,0.18)';
    ctx.beginPath(); ctx.moveTo(x, yTip); ctx.lineTo(x - hw, base); ctx.lineTo(x + hw, base); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(96,184,245,0.85)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - hw - 3, base + 2); ctx.lineTo(x + hw + 3, base + 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(96,184,245,0.35)'; ctx.lineWidth = 1;
    for (let xx = x - hw - 2; xx <= x + hw + 2; xx += 4) {
      ctx.beginPath(); ctx.moveTo(xx, base + 2); ctx.lineTo(xx + 3, base + 7); ctx.stroke();
    }
  }

  // Resorte rotacional standalone (slider + coil): guías horizontales + círculo espiral debajo
  function drawSpringT(x) {
    const rail = 4, hw = 10;
    const yTop = bY - bH / 2 - rail;
    const yBot = bY + bH / 2 + rail;
    // Guías horizontales (libertad de deslizamiento horizontal)
    ctx.strokeStyle = 'rgba(240,160,96,0.50)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x - hw, yTop); ctx.lineTo(x + hw, yTop); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - hw, yBot); ctx.lineTo(x + hw, yBot); ctx.stroke();
    // Vástago corto de la viga al resorte
    ctx.strokeStyle = 'rgba(240,160,96,0.90)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, yBot); ctx.lineTo(x, yBot + 1); ctx.stroke();
    // Símbolo de resorte rotacional
    const yCircBot = drawRotCoil(x, yBot + 1);
    // Placa de suelo
    const gY = yCircBot + 3, ghw = 8;
    ctx.strokeStyle = 'rgba(240,160,96,0.90)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, yCircBot); ctx.lineTo(x, gY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - ghw, gY); ctx.lineTo(x + ghw, gY); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,160,96,0.35)'; ctx.lineWidth = 1;
    for (let xx = x - ghw; xx <= x + ghw; xx += 4) {
      ctx.beginPath(); ctx.moveTo(xx, gY); ctx.lineTo(xx - 3, gY + 5); ctx.stroke();
    }
  }

  // Dibujar cada apoyo en su posición x real
  fSupports.forEach(sup => {
    const px = toX(sup.x);
    const hasSpringV = sup.restrictV     && sup.kV     != null;
    const hasSpringT = sup.restrictTheta && sup.kTheta != null;
    const rigidV     = sup.restrictV     && sup.kV     == null;
    const rigidT     = sup.restrictTheta && sup.kTheta == null;

    if (rigidV && rigidT) {
      // Empotrado puro — sin resortes
      if      (sup.x < 1e-9)       drawFixedSupport(px, 'left');
      else if (sup.x >= L - 1e-9)  drawFixedSupport(px, 'right');
      else                          drawFixedSupportBelow(px);

    } else if (rigidV && hasSpringT) {
      // Traslación rígida + resorte rotacional: coil entre viga y triángulo
      const beamBot = bY + bH / 2;
      ctx.strokeStyle = 'rgba(240,160,96,0.90)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px, beamBot); ctx.lineTo(px, beamBot + 1); ctx.stroke();
      const yCircBot = drawRotCoil(px, beamBot + 1);
      // vástago corto al triángulo
      ctx.strokeStyle = 'rgba(240,160,96,0.90)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px, yCircBot); ctx.lineTo(px, yCircBot + 2); ctx.stroke();
      drawPinFromY(px, yCircBot + 2);

    } else if (hasSpringV && rigidT) {
      drawSpringV(px);
      drawGuideSupport(px);

    } else if (hasSpringV && hasSpringT) {
      // Resorte vertical + resorte rotacional
      drawSpringV(px);
      // Coil encima del zigzag vertical (en la zona de la viga)
      ctx.strokeStyle = 'rgba(240,160,96,0.90)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px, bY - bH/2 - 14); ctx.lineTo(px, bY - bH/2 - 13); ctx.stroke();
      drawRotCoil(px, bY - bH/2 - 13);

    } else if (rigidV) {
      if (sup.restrictU) drawPinFromY(px, bY + bH / 2);  // pin: triángulo + rayas
      else               drawRollerSupport(px);            // rodillo: triángulo + círculos
    } else if (hasSpringV) {
      drawSpringV(px);
    } else if (rigidT) {
      drawGuideSupport(px);
    } else if (hasSpringT) {
      drawSpringT(px);
    }

    // ── Símbolo de asentamiento ────────────────────────────────
    // Flecha discontinua + etiqueta δ bajo el apoyo si hay asentamiento prescrito
    const dv = sup.deltaV || 0;
    const dt = sup.deltaTheta || 0;
    if (rigidV && Math.abs(dv) > 1e-12) {
      const dvLbl = fDeltaVFmt(Math.abs(dv)) + ' ' + fDeltaVLabel();
      const yBase = bY + bH / 2 + 34;   // debajo del símbolo de apoyo
      const yTip  = yBase + 14;
      const arDir = dv > 0 ? 1 : -1;    // positivo = hacia abajo (hundimiento)
      ctx.save();
      ctx.strokeStyle = 'rgba(255,180,60,0.90)';
      ctx.fillStyle   = 'rgba(255,180,60,0.90)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 2]);
      ctx.beginPath(); ctx.moveTo(px, yBase); ctx.lineTo(px, yTip - arDir * 6); ctx.stroke();
      ctx.setLineDash([]);
      // punta de flecha
      ctx.beginPath();
      ctx.moveTo(px, yTip);
      ctx.lineTo(px - 4, yTip - arDir * 7);
      ctx.lineTo(px + 4, yTip - arDir * 7);
      ctx.closePath(); ctx.fill();
      // etiqueta
      ctx.font = '9px DM Mono,monospace';
      ctx.textAlign = 'center';
      ctx.fillText('\u03b4\u1d65=' + (dv > 0 ? '' : '-') + dvLbl, px, yTip + arDir * 10);
      ctx.restore();
    }
    if (rigidT && Math.abs(dt) > 1e-12) {
      const dtLbl = fDeltaRFmt(Math.abs(dt)) + ' ' + fDeltaRLabel();
      const yAnn = bY + bH / 2 + 50;
      ctx.save();
      ctx.font = '9px DM Mono,monospace';
      ctx.fillStyle = 'rgba(255,180,60,0.90)';
      ctx.textAlign = 'center';
      ctx.fillText('\u03b4\u03b8=' + (dt > 0 ? '+' : '') + (dt > 0 ? dtLbl : '-' + dtLbl), px, yAnn);
      ctx.restore();
    }
    // ↔ u=0 indicator on beam midline
    if (sup.restrictU) {
      ctx.save();
      ctx.strokeStyle = 'rgba(176,144,245,0.80)';
      ctx.fillStyle   = 'rgba(176,144,245,0.80)';
      ctx.lineWidth = 1.5;
      // Short doubled horizontal bar at beam midline to signify u=0 wall
      ctx.beginPath(); ctx.moveTo(px - 8, bY - 8); ctx.lineTo(px - 8, bY + 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px - 9, bY - 8); ctx.lineTo(px - 9, bY + 8); ctx.stroke();
      // Small horizontal double-headed arrow
      ctx.beginPath(); ctx.moveTo(px - 8, bY); ctx.lineTo(px + 5, bY); ctx.stroke();
      ctx.font = '8px DM Mono,monospace'; ctx.textAlign = 'center';
      ctx.fillText('u=0', px, bY + bH/2 + 13);
      ctx.restore();
    }
  });

  // Draw loads
  fLoads.forEach(l => {
    ctx.strokeStyle='rgba(80,212,184,0.85)'; ctx.fillStyle='rgba(80,212,184,0.85)';
    if (l.tipo==='pun') {
      const x=toX(+l.x||0);
      // ↑+ convention: positive=upward → arrow from below (dir=+1); negative=downward → from above (dir=-1)
      const dir = l.val > 0 ? 1 : -1;
      const surf = bY + dir * bH/2;   // beam surface on the load side
      ctx.lineWidth=2;
      ctx.beginPath(); ctx.moveTo(x, surf + dir*28); ctx.lineTo(x, surf); ctx.stroke();
      // Arrowhead: point at surf, base away from beam (dir*AH from surf = same side as tail)
      const AH=8;
      ctx.beginPath();
      ctx.moveTo(x, surf);
      ctx.lineTo(x-4, surf + dir*AH);
      ctx.lineTo(x+4, surf + dir*AH);
      ctx.closePath(); ctx.fill();
      ctx.font='9px DM Mono,monospace'; ctx.fillStyle='rgba(80,212,184,0.9)'; ctx.textAlign='center';
      ctx.fillText(fmtSciPreview(+fForceFromSI(+l.val||0).toPrecision(4)) + ' ' + fForceLabel(), x, surf + dir*40);

    } else if (l.tipo==='mom') {
      const x    = toX(+l.x || 0);
      const R    = 18;
      const surf = bY - bH/2;         // beam top surface
      const pos  = (+l.val || 0) >= 0; // ↺+ convention

      ctx.strokeStyle = 'rgba(176,144,245,0.90)';
      ctx.fillStyle   = 'rgba(176,144,245,0.90)';
      ctx.lineWidth   = 1.8;

      if (pos) {
        // ↺ CCW: arc from right (0) to left (π), over the top
        ctx.beginPath();
        ctx.arc(x, surf, R, 0, Math.PI, true);
        ctx.stroke();
        // Arrowhead at left end (x-R, surf): tip at surf, base 9px above
        ctx.beginPath();
        ctx.moveTo(x - R, surf);
        ctx.lineTo(x - R - 5, surf - 9);
        ctx.lineTo(x - R + 5, surf - 9);
        ctx.closePath(); ctx.fill();
      } else {
        // ↻ CW: arc from left (π) to right (0), over the top
        ctx.beginPath();
        ctx.arc(x, surf, R, Math.PI, 0, false);
        ctx.stroke();
        // Arrowhead at right end (x+R, surf)
        ctx.beginPath();
        ctx.moveTo(x + R, surf);
        ctx.lineTo(x + R - 5, surf - 9);
        ctx.lineTo(x + R + 5, surf - 9);
        ctx.closePath(); ctx.fill();
      }

      // Value label above arc
      ctx.font = '9px DM Mono,monospace';
      ctx.fillStyle = 'rgba(176,144,245,0.9)';
      ctx.textAlign = 'center';
      ctx.fillText(fmtSciPreview(+fMomentFromSI(Math.abs(+l.val || 0)).toPrecision(4)) + ' ' + fMomentLabel(), x, surf - R - 5);

    } else if (l.tipo==='dis' || l.tipo==='pol') {
      const x1=toX(l.xa||0), x2=toX(l.xb||L);
      const rawVal = l.tipo==='pol' ? (evalExpr(l.expr,(+l.xa+(+l.xb||L))/2,L)||0) : (+l.val||0);
      // ↑+ convention: positive=upward → from below (dir=+1); negative=downward → from above (dir=-1)
      const dir = rawVal > 0 ? 1 : -1;
      const H_ARR = 30;
      const AH    = 5;
      const surf  = bY + dir * bH/2;
      const tailY = surf + dir * H_ARR;

      // Connecting line along tails
      ctx.strokeStyle='rgba(80,212,184,0.75)'; ctx.lineWidth=1.5;
      ctx.beginPath(); ctx.moveTo(x1, tailY); ctx.lineTo(x2, tailY); ctx.stroke();

      // Arrows with arrowheads every 10px
      ctx.strokeStyle='rgba(80,212,184,0.55)'; ctx.fillStyle='rgba(80,212,184,0.80)';
      ctx.lineWidth=1;
      for (let px=x1; px<=x2+0.5; px+=10) {
        ctx.beginPath(); ctx.moveTo(px, tailY); ctx.lineTo(px, surf); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px, surf);
        ctx.lineTo(px - AH/2, surf + dir*AH);
        ctx.lineTo(px + AH/2, surf + dir*AH);
        ctx.closePath(); ctx.fill();
      }

      // Value label beyond the connecting line
      const lbl = l.tipo==='pol' ? (l.expr||'q(x)') : fmtSciPreview(+fForceFromSI(+l.val||0).toPrecision(4)) + ' ' + fFpLLabel();
      ctx.font='9px DM Mono,monospace'; ctx.fillStyle='rgba(80,212,184,0.9)'; ctx.textAlign='center';
      ctx.fillText(lbl, (x1+x2)/2, tailY + dir*11);

    } else if (l.tipo==='tri') {
      const x1=toX(l.xa||0), x2=toX(l.xb||L);
      const va=+l.va||0, vb=+l.vb||0;
      const H_MAX = 32;
      const AH    = 5;
      const maxAbs = Math.max(Math.abs(va), Math.abs(vb)) || 1;
      // ↑+ convention: dominant positive → from below (domDir=+1)
      const domVal = Math.abs(va) >= Math.abs(vb) ? (va||vb) : (vb||va);
      const domDir = domVal > 0 ? 1 : -1;
      const surf   = bY + domDir * bH/2;
      const haA = H_MAX * Math.abs(va) / maxAbs;
      const haB = H_MAX * Math.abs(vb) / maxAbs;
      const tipA = surf + domDir * haA;
      const tipB = surf + domDir * haB;

      // Filled silhouette polygon
      ctx.beginPath();
      ctx.moveTo(x1, surf); ctx.lineTo(x1, tipA);
      ctx.lineTo(x2, tipB); ctx.lineTo(x2, surf);
      ctx.closePath();
      ctx.fillStyle='rgba(80,212,184,0.12)'; ctx.fill();
      ctx.strokeStyle='rgba(80,212,184,0.60)'; ctx.lineWidth=1; ctx.stroke();

      // Arrows with arrowheads at proportional heights
      const nArr = Math.max(3, Math.round((x2-x1)/10));
      ctx.strokeStyle='rgba(80,212,184,0.50)'; ctx.fillStyle='rgba(80,212,184,0.70)';
      ctx.lineWidth=1;
      for (let i=0; i<=nArr; i++) {
        const frac = i / nArr;
        const px   = x1 + (x2-x1)*frac;
        const qv   = va*(1-frac) + vb*frac;
        if (Math.abs(qv) < 1e-12*maxAbs) continue;
        const h    = H_MAX * Math.abs(qv) / maxAbs;
        const tailY = surf + domDir * h;
        ctx.beginPath(); ctx.moveTo(px, tailY); ctx.lineTo(px, surf); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px, surf);
        ctx.lineTo(px - AH/2, surf + domDir*AH);
        ctx.lineTo(px + AH/2, surf + domDir*AH);
        ctx.closePath(); ctx.fill();
      }

    } else if (l.tipo==='temp') {
      const x1=toX(l.xa||0), x2=toX(l.xb||L);
      const T_s = +l.T_sup || 0, T_i = +l.T_inf || 0;
      const dT  = T_s - T_i;
      // Colors: hot=orange-red, cold=blue
      const hotC  = 'rgba(240,96,72,0.80)';
      const coldC = 'rgba(72,160,240,0.80)';
      const topC  = dT > 0 ? hotC : (dT < 0 ? coldC : 'rgba(160,160,160,0.5)');
      const botC  = dT > 0 ? coldC : (dT < 0 ? hotC : 'rgba(160,160,160,0.5)');
      const topCSolid = dT > 0 ? 'rgba(240,96,72,1)' : 'rgba(72,160,240,1)';
      const botCSolid = dT > 0 ? 'rgba(72,160,240,1)' : 'rgba(240,96,72,1)';
      // Gradient fill on beam
      const grd = ctx.createLinearGradient(0, bY - bH/2, 0, bY + bH/2);
      grd.addColorStop(0, topC);
      grd.addColorStop(1, botC);
      ctx.fillStyle = grd;
      ctx.fillRect(x1, bY - bH/2, x2 - x1, bH);
      // Border
      ctx.strokeStyle = 'rgba(240,200,100,0.45)'; ctx.lineWidth = 1;
      ctx.strokeRect(x1, bY - bH/2, x2 - x1, bH);

      // ── Labels outside the beam ───────────────────────────────
      const cx2 = (x1 + x2) / 2;
      const yTop = bY - bH/2;
      const yBot = bY + bH/2;
      // Label positions
      const ySupLabel = yTop - 18;   // above beam
      const yInfLabel = yBot + 26;   // below beam (below supports)

      // Tick lines: beam fiber → label
      ctx.setLineDash([2, 3]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.moveTo(cx2, yTop); ctx.lineTo(cx2, ySupLabel + 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx2, yBot); ctx.lineTo(cx2, yInfLabel - 10); ctx.stroke();
      ctx.setLineDash([]);

      // T_sup label (above)
      ctx.font = 'bold 11px DM Mono,monospace'; ctx.textAlign = 'center';
      ctx.fillStyle = topCSolid;
      ctx.fillText('T_sup = ' + T_s.toFixed(0) + '\u00B0C', cx2, ySupLabel);

      // T_inf label (below)
      ctx.fillStyle = botCSolid;
      ctx.fillText('T_inf = ' + T_i.toFixed(0) + '\u00B0C', cx2, yInfLabel);

      // Small vertical gradient bar on left edge to reinforce direction
      const barX = x1 - 6, barW = 3, barH2 = bH;
      const grd2 = ctx.createLinearGradient(0, yTop, 0, yBot);
      grd2.addColorStop(0, topC);
      grd2.addColorStop(1, botC);
      ctx.fillStyle = grd2;
      ctx.fillRect(barX, yTop, barW, barH2);
    } else if (l.tipo==='axial') {
      // Horizontal arrow at y = beam midline
      const x = toX(+l.x || 0);
      const val = +l.val || 0;
      const dir = val >= 0 ? 1 : -1;   // +1 = rightward (tracción), -1 = leftward (compresión)
      const AHlen = 28, AHtip = 7;
      const ax1 = x - dir * AHlen, ax2 = x;
      ctx.save();
      ctx.strokeStyle = 'rgba(176,144,245,0.90)';
      ctx.fillStyle   = 'rgba(176,144,245,0.90)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ax1, bY); ctx.lineTo(ax2, bY); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax2, bY);
      ctx.lineTo(ax2 - dir * AHtip, bY - AHtip * 0.5);
      ctx.lineTo(ax2 - dir * AHtip, bY + AHtip * 0.5);
      ctx.closePath(); ctx.fill();
      ctx.font = '9px DM Mono,monospace';
      ctx.fillStyle = 'rgba(176,144,245,0.95)';
      ctx.textAlign = dir >= 0 ? 'right' : 'left';
      ctx.fillText('N=' + fmtSciPreview(+fForceFromSI(val).toPrecision(4)) + ' ' + fForceLabel(), ax1 - dir * 2, bY - 5);
      ctx.restore();
    }
  });

  // Selected x indicator + section viewer
  // Use last clicked chart first so clicking any chart updates the section
  const priorityCharts=['fcN','fcM','fcV2','fcV','fcTheta','fcQ','fcTau','fcSig','fcRas'];
  const orderedCharts = fLastClickedChart
    ? [fLastClickedChart, ...priorityCharts.filter(c=>c!==fLastClickedChart)]
    : priorityCharts;
  let selXm = null;
  for(const cid of orderedCharts){
    if(fSelectedPoints[cid]!==undefined && fLastSolveData){
      const idx=fSelectedPoints[cid];
      // x del punto tocado, leído del propio gráfico (V y M tienen puntos extra en saltos y extremos)
      const _ch = fCharts[cid], _pt = _ch && _ch.data.datasets[0].data[idx];
      if (_pt && isFinite(_pt.x)) { selXm = _pt.x; break; }
      const isNode=(cid==='fcV'||cid==='fcTheta'||cid==='fcM');
      const xNs = fLastSolveData.xN;
      selXm = xNs ? (isNode ? xNs[Math.min(idx, xNs.length - 1)] : (xNs[idx] + xNs[Math.min(idx + 1, xNs.length - 1)]) / 2)
                  : (isNode ? idx*fLastSolveData.le : (idx+0.5)*fLastSolveData.le);
      break;
    }
  }
  if(selXm!==null){
    const sx=toX(selXm);
    ctx.strokeStyle='rgba(245,200,66,0.5)';ctx.lineWidth=1;ctx.setLineDash([3,3]);
    ctx.beginPath();ctx.moveTo(sx,4);ctx.lineTo(sx,H-4);ctx.stroke();
    ctx.setLineDash([]);
    document.getElementById('fBeamBadge').textContent='x = '+selXm.toFixed(4)+' m';
    drawFlexSection(selXm);
  } else {
    document.getElementById('fBeamBadge').textContent='—';
    drawFlexSection(null);
  }

  // x-axis labels
  ctx.fillStyle='rgba(255,255,255,0.20)';ctx.font='9px DM Mono,monospace';ctx.textAlign='center';
  ctx.fillText('0',bX1,H-4);ctx.fillText('L='+L.toFixed(3)+'m',bX2,H-4);
}

// ── CROSS-SECTION VIEWER (below cortante, torsion-style) ──────
function fSecGoToX(val) {
  if (!fLastSolveData) return;
  const x = parseFloat(val);
  const L = fLastSolveData.L;
  if (isNaN(x)) return;
  const xClamped = Math.max(0, Math.min(L, x));
  drawFlexSection(xClamped);
}

function drawFlexSection(xPos) {
  const cvs   = document.getElementById('cvFlexSec');
  const info  = document.getElementById('fSecInfo');
  const badge = document.getElementById('fSecBadge');
  const xinput = document.getElementById('fSecXInput');
  if (!cvs || !info) return;

  const dpr = window.devicePixelRatio || 1;
  const W   = cvs.offsetWidth || 600;
  const H   = 280;
  cvs.width  = W * dpr;
  cvs.height = H * dpr;
  cvs.style.height = H + 'px';
  const ctx = cvs.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  // Background
  const bg = ctx.createLinearGradient(0,0,0,H);
  bg.addColorStop(0,'rgba(30,35,45,0.8)');
  bg.addColorStop(1,'rgba(18,22,30,0.8)');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.roundRect(0,0,W,H,8); ctx.fill();

  if (!xPos && xPos !== 0) {
    ctx.fillStyle='rgba(255,255,255,0.15)';
    ctx.font='12px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('Haz click en un gráfico para', W/2, H/2-8);
    ctx.fillText('ver la sección transversal', W/2, H/2+10);
    badge.textContent = '—';
    info.innerHTML = '';
    return;
  }

  // Find segment
  const seg   = fSegs.find(s=>xPos>=s.xa-1e-9&&xPos<=s.xb+1e-9) || fSegs[fSegs.length-1];
  const props = fSecProps(seg);
  badge.textContent = 'x = ' + xPos.toFixed(4) + ' m · seg. ' + (fSegs.indexOf(seg)+1);
  if (xinput && document.activeElement !== xinput) xinput.value = xPos.toFixed(4);

  // Section geometry
  let H_tot, B_tot;
  if      (seg.secType==='circ')                         { H_tot=seg.d||0.05;  B_tot=seg.d||0.05; }
  else if (seg.secType==='circH')                        { H_tot=seg.d||0.10;  B_tot=seg.d||0.10; }
  else if (seg.secType==='rect')                         { H_tot=seg.h||0.10;  B_tot=seg.b||0.05; }
  else if (seg.secType==='rectH')                        { H_tot=seg.h||0.20;  B_tot=seg.b||0.10; }
  else if (seg.secType==='Isym')                         { H_tot=2*(seg.tf||0.01)+(seg.hw||0.10); B_tot=seg.bf||0.10; }
  else if (seg.secType==='Tsec'||seg.secType==='Tinv')   { H_tot=(seg.tf||0.01)+(seg.hw||0.10);   B_tot=seg.bf||0.10; }
  else if (seg.secType==='composite') {
    const bounds = fCompositeBounds(seg.layers||[]);
    H_tot = props.H_tot || Math.max(bounds.yMax - bounds.yMin, 0.05);
    B_tot = Math.max(bounds.xMax - bounds.xMin, 0.02);
  }
  else { H_tot=seg.h||0.10; B_tot=seg.b||0.05; }

  // M and V at xPos
  let M_at_x = 0, V_at_x = 0;
  if (fLastSolveData) {
    const { M_nodes, V_nodes, le, nEl, xN } = fLastSolveData;
    const ni = fNodeNear(xPos);
    M_at_x = fLastSolveData.M_R ? fMAtX(xPos) : (M_nodes[ni] || 0);
    V_at_x = fLastSolveData.M_R ? fVAtX(xPos) : (V_nodes ? (V_nodes[ni] || 0) : 0);
  }

  const isComposite = seg.secType === 'composite';

  // ── 3-zone layout: [ST | σ(y) | τ(y)] ───────────────────────
  const padTop  = 22, padBot = 10, padSide = 8;
  const zW      = W / 3;
  const drawH   = H - padTop - padBot;

  // Scale: fit section entirely in zone 0
  const stAvailW = zW - 2 * padSide;
  let sc = Math.min(stAvailW / B_tot, drawH / H_tot) * 0.85;
  sc = Math.max(sc, 15 / Math.max(B_tot, H_tot));

  const secW = B_tot * sc;
  const secH = H_tot * sc;

  // Common y anchor: vertically centre the section across the full canvas height
  const yBot    = padTop + (drawH + secH) / 2;   // canvas-y at y=0 (bottom fibre)
  const yTop_px = yBot - secH;                    // canvas-y at y=H_tot (top fibre)
  const toY     = yf => yBot - yf * sc;

  // Composite coordinate offset
  const yRef_c = isComposite ? fCompositeBounds(seg.layers||[]).yMin : 0;
  const toYc_d = yg => yBot - (yg - yRef_c) * sc;

  // Section x-centre (zone 0)
  const cx = zW / 2;

  // ── Zone dividers ─────────────────────────────────────────────
  ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
  [zW, 2*zW].forEach(x => {
    ctx.beginPath(); ctx.moveTo(x, 2); ctx.lineTo(x, H-2); ctx.stroke();
  });

  // Zone labels
  const lblY = padTop - 6;
  ctx.font = '9px DM Mono,monospace'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.30)';
  ctx.fillText('sección transversal', zW/2, lblY);
  ctx.fillStyle = 'rgba(96,184,245,0.65)';
  ctx.fillText('σ(y) · esfuerzo normal', zW + zW/2, lblY);
  ctx.fillStyle = 'rgba(240,160,96,0.65)';
  ctx.fillText('τ(y) · esfuerzo tangencial', 2*zW + zW/2, lblY);

  // ── Draw section geometry (zone 0) ────────────────────────────
  const secColor = '#f0a060';

  function drawRectSec(y_bot_m, h_m, w_m, label, labelSide) {
    const px = cx - w_m*sc/2;
    const py = toY(y_bot_m + h_m);
    const pw = w_m*sc, ph = h_m*sc;
    ctx.fillStyle   = secColor+'22';
    ctx.strokeStyle = secColor+'cc';
    ctx.lineWidth   = 1.5;
    ctx.fillRect(px,py,pw,ph); ctx.strokeRect(px,py,pw,ph);
    if (label) {
      ctx.fillStyle='rgba(240,160,96,0.55)'; ctx.font='9px DM Mono,monospace';
      ctx.textAlign = labelSide==='left' ? 'right' : 'left';
      ctx.fillText(label, labelSide==='left' ? px-4 : px+pw+4, py+ph/2+3);
    }
  }

  if (seg.secType==='circ') {
    const r=(seg.d||0.05)/2*sc;
    const pcy=toY((seg.d||0.05)/2);
    ctx.beginPath(); ctx.arc(cx,pcy,r,0,Math.PI*2);
    ctx.fillStyle=secColor+'22'; ctx.fill();
    ctx.strokeStyle=secColor+'cc'; ctx.lineWidth=1.5; ctx.stroke();
    ctx.strokeStyle='rgba(240,160,96,0.4)'; ctx.lineWidth=0.8; ctx.setLineDash([3,3]);
    ctx.beginPath(); ctx.moveTo(cx-r-8,pcy); ctx.lineTo(cx+r+8,pcy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle='rgba(240,160,96,0.7)'; ctx.font='10px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('⌀ '+(((seg.d||0.05)*100).toFixed(1))+' cm', cx, Math.min(pcy+r+16, H-6));

  } else if (seg.secType==='circH') {
    const Ro=(seg.d||0.10)/2, t_m=Math.min(Math.max(seg.t||0.005,1e-4), Ro-1e-4);
    const Ri=Ro-t_m;
    const ro_px=Ro*sc, ri_px=Ri*sc;
    const pcy=toY(Ro);
    // Ring: outer filled, inner cleared (evenodd winding)
    ctx.beginPath(); ctx.arc(cx,pcy,ro_px,0,Math.PI*2); ctx.arc(cx,pcy,ri_px,0,Math.PI*2,true);
    ctx.fillStyle=secColor+'28'; ctx.fill('evenodd');
    ctx.strokeStyle=secColor+'cc'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.arc(cx,pcy,ro_px,0,Math.PI*2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx,pcy,ri_px,0,Math.PI*2); ctx.stroke();
    // Neutral axis
    ctx.strokeStyle='rgba(240,160,96,0.4)'; ctx.lineWidth=0.8; ctx.setLineDash([3,3]);
    ctx.beginPath(); ctx.moveTo(cx-ro_px-8,pcy); ctx.lineTo(cx+ro_px+8,pcy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle='rgba(240,160,96,0.7)'; ctx.font='9px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('⌀'+(Ro*2*100).toFixed(1)+' t='+(t_m*100).toFixed(1)+' cm', cx, Math.min(pcy+ro_px+14,H-6));
    // Thickness annotation
    ctx.strokeStyle=secColor+'90'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(cx+ri_px,pcy); ctx.lineTo(cx+ro_px,pcy); ctx.stroke();
    ctx.fillStyle=secColor+'bb'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='left';
    ctx.fillText('t', cx+ro_px+4, pcy+3);

  } else if (seg.secType==='rect') {
    drawRectSec(0, seg.h||0.10, seg.b||0.05, null, null);
    ctx.fillStyle='rgba(240,160,96,0.55)'; ctx.font='9px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('b='+(((seg.b||0.05)*100).toFixed(1))+'cm', cx, Math.min(yBot+14, H-4));
    ctx.textAlign='right';
    ctx.fillText('h='+(((seg.h||0.10)*100).toFixed(1))+'cm', cx-secW/2-5, toY((seg.h||0.10)/2)+3);

  } else if (seg.secType==='rectH') {
    const B=seg.b||0.10, Hh=seg.h||0.20, t_m=Math.min(Math.max(seg.t||0.01,1e-4),Math.min(B,Hh)/2-1e-4);
    const bi=B-2*t_m, hi=Hh-2*t_m;
    const t_px=t_m*sc;
    const ox=cx-B*sc/2, ow=B*sc, oh=Hh*sc, oy_top=toY(Hh);
    // Draw 4 wall strips
    ctx.fillStyle=secColor+'28'; ctx.strokeStyle='rgba(0,0,0,0)'; ctx.lineWidth=0;
    ctx.fillRect(ox,           oy_top,        ow,    t_px);         // top flange
    ctx.fillRect(ox,           oy_top+oh-t_px, ow,   t_px);         // bottom flange
    ctx.fillRect(ox,           oy_top+t_px,   t_px,  oh-2*t_px);    // left web
    ctx.fillRect(ox+ow-t_px,   oy_top+t_px,   t_px,  oh-2*t_px);    // right web
    // Outer outline
    ctx.strokeStyle=secColor+'cc'; ctx.lineWidth=1.5;
    ctx.strokeRect(ox, oy_top, ow, oh);
    // Inner void outline
    ctx.strokeStyle=secColor+'55'; ctx.lineWidth=1;
    ctx.strokeRect(ox+t_px, oy_top+t_px, ow-2*t_px, oh-2*t_px);
    // Dimension labels
    ctx.fillStyle='rgba(240,160,96,0.65)'; ctx.font='9px DM Mono,monospace'; ctx.textAlign='center';
    ctx.fillText('B='+(B*100).toFixed(1)+' H='+(Hh*100).toFixed(1)+' t='+(t_m*100).toFixed(1)+' cm',
                 cx, Math.min(yBot+14, H-4));
    // Inner dims
    ctx.fillStyle='rgba(240,160,96,0.35)'; ctx.font='8px DM Mono,monospace';
    ctx.fillText((bi*100).toFixed(1)+'×'+(hi*100).toFixed(1), cx, toY(Hh/2)+3);

  } else if (seg.secType==='Isym') {
    const tf=seg.tf||0.01, hw=seg.hw||0.10, bf=seg.bf||0.10, tw=seg.tw||0.008;
    drawRectSec(0,     tf, bf, 'ala',  'left');
    drawRectSec(tf,    hw, tw, 'alma', 'left');
    drawRectSec(tf+hw, tf, bf, 'ala',  'left');
    ctx.fillStyle='rgba(240,160,96,0.45)'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='left';
    const rx = Math.min(cx+secW/2+4, zW-2);
    ctx.fillText('bf='+((bf*100).toFixed(1))+'cm', rx, toY(tf+hw+tf/2)+3);
    ctx.fillText('hw='+((hw*100).toFixed(1))+'cm', rx, toY(tf+hw/2)+3);
    ctx.fillText('tf='+((tf*100).toFixed(1))+'cm', rx, toY(tf/2)+3);

  } else if (seg.secType==='Tsec') {
    const tf=seg.tf||0.01, hw=seg.hw||0.10, bf=seg.bf||0.10, tw=seg.tw||0.008;
    drawRectSec(0,  hw, tw, 'alma', 'left');
    drawRectSec(hw, tf, bf, 'ala',  'left');
    ctx.fillStyle='rgba(240,160,96,0.45)'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='left';
    const rx=Math.min(cx+secW/2+4, zW-2);
    ctx.fillText('bf='+((bf*100).toFixed(1))+'cm', rx, toY(hw+tf/2)+3);
    ctx.fillText('hw='+((hw*100).toFixed(1))+'cm', rx, toY(hw/2)+3);

  } else if (seg.secType==='Tinv') {
    const tf=seg.tf||0.01, hw=seg.hw||0.10, bf=seg.bf||0.10, tw=seg.tw||0.008;
    drawRectSec(0,  tf, bf, 'ala',  'left');
    drawRectSec(tf, hw, tw, 'alma', 'left');
    ctx.fillStyle='rgba(240,160,96,0.45)'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='left';
    const rx=Math.min(cx+secW/2+4, zW-2);
    ctx.fillText('bf='+((bf*100).toFixed(1))+'cm', rx, toY(tf/2)+3);
    ctx.fillText('hw='+((hw*100).toFixed(1))+'cm', rx, toY(tf+hw/2)+3);

  } else if (seg.secType==='composite') {
    const layerColors = ['#60b8f5','#f5c842','#50d4b8','#f0a060','#b090f5','#f07070'];
    const layers = seg.layers || [];
    const bounds = fCompositeBounds(layers);
    const yRef   = bounds.yMin;
    const toYc   = yg => yBot - (yg - yRef) * sc;
    const pxCtr  = xc => cx + xc * sc;

    function compBlock(pxL, pyT, pw, ph, col) {
      ctx.fillStyle=col+'22'; ctx.strokeStyle=col+'cc'; ctx.lineWidth=1.5;
      ctx.fillRect(pxL,pyT,pw,ph); ctx.strokeRect(pxL,pyT,pw,ph);
    }
    layers.forEach((lay, li) => {
      const col  = layerColors[li % layerColors.length];
      const dims = fLayerDims(lay);
      const xc_lay = lay.x_center||0, yc_lay = lay.y_center||0;
      const px_c = pxCtr(xc_lay);
      const lbl  = `${li+1}`;
      if (lay.type === 'rect') {
        const pw=dims.w*sc, ph=dims.h*sc;
        const pxL=px_c-pw/2, pyT=toYc(yc_lay+dims.h/2);
        compBlock(pxL,pyT,pw,ph,col);
        ctx.fillStyle=col+'dd'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
        ctx.fillText(((dims.w*100).toFixed(0))+'×'+((dims.h*100).toFixed(0)), pxL+pw/2, pyT+ph/2+3);
        ctx.fillText(lbl, pxL+pw/2, pyT+9);
      } else if (lay.type === 'circ') {
        const r=dims.w/2*sc;
        ctx.beginPath(); ctx.arc(px_c, toYc(yc_lay), r, 0, Math.PI*2);
        ctx.fillStyle=col+'22'; ctx.fill(); ctx.strokeStyle=col+'cc'; ctx.lineWidth=1.5; ctx.stroke();
        ctx.fillStyle=col+'dd'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
        ctx.fillText('⌀'+((dims.w*100).toFixed(0))+'·'+lbl, px_c, toYc(yc_lay)+r+11);
      } else if (lay.type === 'Isym') {
        const {bf,tf,hw,tw}={bf:lay.bf||0.10,tf:lay.tf||0.01,hw:lay.hw||0.10,tw:lay.tw||0.008};
        const y0=yc_lay-dims.h/2;
        compBlock(px_c-bf*sc/2, toYc(y0+tf),      bf*sc, tf*sc, col);
        compBlock(px_c-tw*sc/2, toYc(y0+tf+hw),   tw*sc, hw*sc, col);
        compBlock(px_c-bf*sc/2, toYc(y0+2*tf+hw), bf*sc, tf*sc, col);
        ctx.fillStyle=col+'cc'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
        ctx.fillText('I·'+lbl, px_c, toYc(y0+tf+hw/2)+3);
      } else if (lay.type === 'Tsec') {
        const {bf,tf,hw,tw}={bf:lay.bf||0.10,tf:lay.tf||0.01,hw:lay.hw||0.10,tw:lay.tw||0.008};
        const y0=yc_lay-dims.h/2;
        compBlock(px_c-tw*sc/2, toYc(y0+hw),    tw*sc, hw*sc, col);
        compBlock(px_c-bf*sc/2, toYc(y0+hw+tf), bf*sc, tf*sc, col);
        ctx.fillStyle=col+'cc'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
        ctx.fillText('T↑·'+lbl, px_c, toYc(y0+hw/2)+3);
      } else if (lay.type === 'Tinv') {
        const {bf,tf,hw,tw}={bf:lay.bf||0.10,tf:lay.tf||0.01,hw:lay.hw||0.10,tw:lay.tw||0.008};
        const y0=yc_lay-dims.h/2;
        compBlock(px_c-bf*sc/2, toYc(y0+tf),    bf*sc, tf*sc, col);
        compBlock(px_c-tw*sc/2, toYc(y0+tf+hw), tw*sc, hw*sc, col);
        ctx.fillStyle=col+'cc'; ctx.font='8px DM Mono,monospace'; ctx.textAlign='center';
        ctx.fillText('T↓·'+lbl, px_c, toYc(y0+tf+hw/2)+3);
      }
    });
  }

  // ── Centroid dashed line (zone 0 only) ────────────────────────
  const yc_px = toY(props.yc);
  ctx.strokeStyle='rgba(245,200,66,0.55)'; ctx.lineWidth=1; ctx.setLineDash([5,4]);
  ctx.beginPath();
  ctx.moveTo(Math.max(cx - secW/2 - 10, 2), yc_px);
  ctx.lineTo(Math.min(cx + secW/2 + 10, zW - 4), yc_px);
  ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle='rgba(245,200,66,0.75)'; ctx.font='9px DM Mono,monospace'; ctx.textAlign='center';
  ctx.fillText('ȳ='+(props.yc*100).toFixed(2)+'cm (filo inf.)', cx, yc_px - 5);

  // ── σ(y) zone (zone 1) ────────────────────────────────────────
  const c_top = H_tot - props.yc;
  const c_bot = props.yc;
  const c_max = Math.max(c_top, c_bot);
  const N_SI    = fGetN_at(xPos);
  const sigma_N = props.A > 0 ? N_SI / props.A : 0;  // σ_N_tr for composite; σ_N actual for simple
  let sig_top_SI, sig_bot_SI, sig_max_abs;
  let _cmpLayers = null;  // sorted layer data for piecewise diagram (composite only)
  if (isComposite && props.layers_contribution && props.layers_contribution.length) {
    const I_tr = props.Ix, yc_g = props.yc_global, sigma_N_tr = sigma_N;
    _cmpLayers = props.layers_contribution.map((lc, li) => {
      const lay = seg.layers[li];
      const dims = fLayerDims(lay);
      return { n: lc.n, y_b: (lay.y_center||0) - dims.h/2, y_t: (lay.y_center||0) + dims.h/2 };
    }).sort((a, b) => a.y_b - b.y_b);
    const bL = _cmpLayers[0], tL = _cmpLayers[_cmpLayers.length - 1];
    sig_bot_SI = I_tr > 0 ? bL.n*(sigma_N_tr - M_at_x*(bL.y_b - yc_g)/I_tr) : bL.n*sigma_N_tr;
    sig_top_SI = I_tr > 0 ? tL.n*(sigma_N_tr - M_at_x*(tL.y_t - yc_g)/I_tr) : tL.n*sigma_N_tr;
    sig_max_abs = 1e-12;
    _cmpLayers.forEach(({ n, y_b, y_t }) => {
      [y_b, y_t].forEach(y => {
        const s = I_tr > 0 ? n*(sigma_N_tr - M_at_x*(y - yc_g)/I_tr) : n*sigma_N_tr;
        sig_max_abs = Math.max(sig_max_abs, Math.abs(s));
      });
    });
  } else {
    sig_top_SI = (props.Ix > 0 ? -M_at_x * c_top / props.Ix : 0) + sigma_N;
    sig_bot_SI = (props.Ix > 0 ?  M_at_x * c_bot / props.Ix : 0) + sigma_N;
    sig_max_abs = Math.max(Math.abs(sig_top_SI), Math.abs(sig_bot_SI), 1e-12);
  }

  // σ axis is centred in zone 1; diagram extends ± sigRange on each side
  const sigAxisX = zW + zW / 2;          // centre of zone 1
  const sigRange  = zW / 2 - padSide;   // max half-width

  // Axis line (zero-stress line)
  ctx.strokeStyle='rgba(255,255,255,0.18)'; ctx.lineWidth=0.8;
  ctx.beginPath(); ctx.moveTo(sigAxisX, yTop_px - 8); ctx.lineTo(sigAxisX, yBot + 8); ctx.stroke();

  // Top / bottom edge ticks
  ctx.strokeStyle='rgba(255,255,255,0.15)'; ctx.lineWidth=0.6;
  [yTop_px, yBot].forEach(py => {
    ctx.beginPath(); ctx.moveTo(sigAxisX-4, py); ctx.lineTo(sigAxisX+4, py); ctx.stroke();
  });

  // N/A reference line (dashed) when axial load is present
  if (N_SI !== 0) {
    const sigma_N_px = sigAxisX + (sigma_N / sig_max_abs) * sigRange;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 0.8; ctx.setLineDash([3,3]);
    ctx.beginPath(); ctx.moveTo(sigma_N_px, yTop_px - 6); ctx.lineTo(sigma_N_px, yBot + 6); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = '8px DM Mono,monospace'; ctx.textAlign = 'center';
    ctx.fillText('N/A', sigma_N_px, yTop_px - 8);
  }

  // σ polygon — axis at centre, positive right, negative left
  const sig_top_px = sigAxisX + (sig_top_SI/sig_max_abs)*sigRange;
  const sig_bot_px = sigAxisX + (sig_bot_SI/sig_max_abs)*sigRange;

  if (_cmpLayers) {
    // Composite: piecewise trapezoidal σ diagram, one trapezoid per layer
    const I_tr = props.Ix, yc_g = props.yc_global, sigma_N_tr = sigma_N;
    _cmpLayers.forEach(({ n, y_b, y_t }) => {
      const sig_b = I_tr > 0 ? n*(sigma_N_tr - M_at_x*(y_b - yc_g)/I_tr) : n*sigma_N_tr;
      const sig_t = I_tr > 0 ? n*(sigma_N_tr - M_at_x*(y_t - yc_g)/I_tr) : n*sigma_N_tr;
      const cy_b = yBot - (y_b - yRef_c) * sc;
      const cy_t = yBot - (y_t - yRef_c) * sc;
      const cx_b = sigAxisX + (sig_b/sig_max_abs)*sigRange;
      const cx_t = sigAxisX + (sig_t/sig_max_abs)*sigRange;
      const avgSig = (sig_b + sig_t) / 2;
      ctx.beginPath();
      ctx.moveTo(sigAxisX, cy_b); ctx.lineTo(cx_b, cy_b);
      ctx.lineTo(cx_t, cy_t); ctx.lineTo(sigAxisX, cy_t);
      ctx.closePath();
      ctx.fillStyle = avgSig >= 0 ? 'rgba(240,100,100,0.18)' : 'rgba(96,184,245,0.18)';
      ctx.fill();
      ctx.strokeStyle = avgSig >= 0 ? '#f07070dd' : '#60b8f5dd';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx_b, cy_b); ctx.lineTo(cx_t, cy_t); ctx.stroke();
      if (sig_b * sig_t < 0) {  // zero crossing inside this layer
        const t_frac = -sig_b / (sig_t - sig_b);
        const cy_0 = cy_b + (cy_t - cy_b) * t_frac;
        ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1; ctx.setLineDash([4,3]);
        ctx.beginPath(); ctx.moveTo(sigAxisX-sigRange-4, cy_0); ctx.lineTo(sigAxisX+sigRange+4, cy_0); ctx.stroke();
        ctx.setLineDash([]);
      }
    });
  } else if (sig_top_SI * sig_bot_SI < 0) {
    // Non-composite, sign changes — split into two colored triangles
    const t = -sig_bot_SI / (sig_top_SI - sig_bot_SI);
    const na_y = yBot + (yTop_px - yBot) * t;
    const upperIsPos = sig_top_SI > 0;
    ctx.beginPath();
    ctx.moveTo(sigAxisX, yTop_px); ctx.lineTo(sig_top_px, yTop_px); ctx.lineTo(sigAxisX, na_y);
    ctx.closePath();
    ctx.fillStyle = upperIsPos ? 'rgba(240,100,100,0.18)' : 'rgba(96,184,245,0.18)'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sigAxisX, na_y); ctx.lineTo(sig_bot_px, yBot); ctx.lineTo(sigAxisX, yBot);
    ctx.closePath();
    ctx.fillStyle = upperIsPos ? 'rgba(96,184,245,0.18)' : 'rgba(240,100,100,0.18)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1; ctx.setLineDash([4,3]);
    ctx.beginPath(); ctx.moveTo(sigAxisX - sigRange - 4, na_y); ctx.lineTo(sigAxisX + sigRange + 4, na_y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = upperIsPos ? '#f07070dd' : '#60b8f5dd'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sig_top_px, yTop_px); ctx.lineTo(sig_bot_px, yBot); ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(sigAxisX, yTop_px); ctx.lineTo(sig_top_px, yTop_px);
    ctx.lineTo(sig_bot_px, yBot); ctx.lineTo(sigAxisX, yBot);
    ctx.closePath();
    const isPos = sig_top_SI >= 0;
    ctx.fillStyle = isPos ? 'rgba(240,100,100,0.18)' : 'rgba(96,184,245,0.18)'; ctx.fill();
    ctx.strokeStyle = isPos ? '#f07070dd' : '#60b8f5dd'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sig_top_px, yTop_px); ctx.lineTo(sig_bot_px, yBot); ctx.stroke();
  }

  // σ labels — clipped to stay inside zone 1
  const sig_top_u = fStressFromSI(sig_top_SI);
  const sig_bot_u = fStressFromSI(sig_bot_SI);
  ctx.font='9px DM Mono,monospace';
  ctx.fillStyle = sig_top_SI > 0 ? '#f09090' : '#90b8f5';
  ctx.textAlign = sig_top_px >= sigAxisX ? 'left' : 'right';
  ctx.fillText(sig_top_u.toFixed(2)+' '+fStressLabel(),
    sig_top_px + (sig_top_px>=sigAxisX ? 3 : -3), yTop_px + 10);
  ctx.fillStyle = sig_bot_SI < 0 ? '#f09090' : '#90b8f5';
  ctx.textAlign = sig_bot_px >= sigAxisX ? 'left' : 'right';
  ctx.fillText(sig_bot_u.toFixed(2)+' '+fStressLabel(),
    sig_bot_px + (sig_bot_px>=sigAxisX ? 3 : -3), yBot - 4);

  // ── τ(y) zone (zone 2) ────────────────────────────────────────
  const scan  = isComposite ? fCompositeShearScan(seg) : fSimpleShearScan(seg);
  const scanI = isComposite ? scan.I_tr : scan.I;

  let tau_max_SI_diag = 0;
  if (scan.QoB_max > 0 && scanI > 0)
    tau_max_SI_diag = Math.abs(V_at_x) * scan.QoB_max / scanI;

  const tauAxisX = 2*zW + padSide;
  const tauRange  = 3*zW - tauAxisX - padSide;
  const tauScale  = tau_max_SI_diag > 1e-12 ? tau_max_SI_diag : 1;

  // Axis line
  ctx.strokeStyle='rgba(255,255,255,0.18)'; ctx.lineWidth=0.8;
  ctx.beginPath(); ctx.moveTo(tauAxisX, yTop_px - 8); ctx.lineTo(tauAxisX, yBot + 8); ctx.stroke();

  // Top / bottom edge ticks
  ctx.strokeStyle='rgba(255,255,255,0.15)'; ctx.lineWidth=0.6;
  [yTop_px, yBot].forEach(py => {
    ctx.beginPath(); ctx.moveTo(tauAxisX-4, py); ctx.lineTo(tauAxisX+4, py); ctx.stroke();
  });

  if (scan.y_arr.length > 1) {
    const pts = scan.y_arr.map((yg, i) => {
      const tau_SI = scanI > 0 ? Math.abs(V_at_x) * scan.QoB_arr[i] / scanI : 0;
      return [tauAxisX + (tau_SI / tauScale) * tauRange, toYc_d(yg)];
    });

    if (isComposite) {
      (seg.layers || []).forEach(lay => {
        const dims = fLayerDims(lay);
        const yc_l = lay.y_center || 0;
        [yc_l - dims.h/2, yc_l + dims.h/2].forEach(yb => {
          const py = toYc_d(yb);
          ctx.strokeStyle='rgba(255,255,255,0.12)'; ctx.lineWidth=0.6; ctx.setLineDash([3,3]);
          ctx.beginPath(); ctx.moveTo(tauAxisX, py); ctx.lineTo(tauAxisX+tauRange+4, py); ctx.stroke();
          ctx.setLineDash([]);
        });
      });
    }

    ctx.beginPath();
    ctx.moveTo(tauAxisX, pts[0][1]);
    pts.forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.lineTo(tauAxisX, pts[pts.length-1][1]);
    ctx.closePath();
    ctx.fillStyle='rgba(240,160,96,0.15)'; ctx.fill();

    ctx.strokeStyle='#f0a060cc'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    pts.forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.stroke();

    // τ_max label at the y of maximum τ
    let y_at_max = isComposite
      ? (props.yc_global != null ? props.yc_global : yRef_c + H_tot/2)
      : props.yc;
    let maxQoB = -Infinity;
    scan.y_arr.forEach((yg, i) => {
      if (scan.QoB_arr[i] > maxQoB) { maxQoB = scan.QoB_arr[i]; y_at_max = yg; }
    });
    const tau_max_u = fStressFromSI(tau_max_SI_diag);
    ctx.fillStyle='#f0a060'; ctx.font='9px DM Mono,monospace'; ctx.textAlign='left';
    const tauLblX = Math.min(tauAxisX + tauRange + 2, W - 60);
    ctx.fillText(tau_max_u.toFixed(2)+' '+fStressLabel(), tauLblX, toYc_d(y_at_max) + 3);
  }

  // ── Save state for hover ──────────────────────────────────────
  fSecDiagState = { xPos, seg, props, M_at_x, V_at_x, H_tot, B_tot,
                    yBot, yTop_px, secH, sc, W, H,
                    sigAxisX, sigRange, sig_max_abs, sigma_N,
                    tauAxisX, tauRange, tauScale,
                    scan, scanI, yRef_c, tau_max_SI_diag };
  fAttachSecHover();

  // ── Info panel (below canvas) ─────────────────────────────────
  const Ix_cm4 = (props.Ix*1e8).toFixed(3), Iy_cm4 = (props.Iy*1e8).toFixed(3);
  const A_cm2  = (props.A*1e4).toFixed(3),  yc_cm  = (props.yc*100).toFixed(3);
  const c_cm   = (c_max*100).toFixed(3);
  const EI_SI  = fERef(seg) * props.Ix;
  const EI_str = EI_SI > 1e6 ? (EI_SI/1e6).toFixed(3)+' MN·m²' : EI_SI.toExponential(3)+' N·m²';
  const M_u    = fMomentFromSI(M_at_x);
  const V_u    = fForceFromSI(V_at_x);

  const N_u   = fForceFromSI(N_SI);
  const rows = [
    ['Ix',      Ix_cm4+' cm⁴',   'var(--acc)'],
    ['Iy',      Iy_cm4+' cm⁴',   'var(--txt2)'],
    ['A',       A_cm2 +' cm²',   'var(--txt2)'],
    ['ȳ',       yc_cm +' cm',    'var(--txt2)'],
    ['c',       c_cm  +' cm',    'var(--orange)'],
    ['EI',      EI_str,          'var(--blue)'],
    ['M(x)',    M_u.toFixed(3)+' '+fMomentLabel(),                             'var(--acc)'],
    ['V(x)',    V_u.toFixed(3)+' '+fForceLabel(),                              'var(--red)'],
    ...(N_SI !== 0 ? [
      ['N(x)',  N_u.toFixed(3)+' '+fForceLabel(),                              N_SI>0?'var(--red)':'var(--blue)'],
      ['σ_N',   fStressFromSI(sigma_N).toFixed(3)+' '+fStressLabel(),          N_SI>0?'var(--red)':'var(--blue)'],
    ] : []),
    ['σ tope',  sig_top_u.toFixed(3)+' '+fStressLabel(), sig_top_SI>0?'var(--red)':'var(--blue)'],
    ['σ bot',   sig_bot_u.toFixed(3)+' '+fStressLabel(), sig_bot_SI<0?'var(--red)':'var(--blue)'],
    ['τ_v máx', fStressFromSI(tau_max_SI_diag).toFixed(3)+' '+fStressLabel(), 'var(--orange)'],
  ];

  info.innerHTML = rows.map(([k,v,c])=>`
    <div style="display:flex;gap:4px;align-items:baseline;padding:2px 7px;border-radius:5px;background:rgba(255,255,255,0.03);white-space:nowrap">
      <span style="color:var(--txt3);font-size:10px">${k}</span>
      <span style="color:${c};font-weight:600;font-size:11px">${v}</span>
    </div>`).join('');
}

// ── INTERACTIVE σ(y) HOVER ────────────────────────────────────
// Store diagram geometry for hover hit-testing
let fSecDiagState = null;

function fAttachSecHover() {
  const cvs = document.getElementById('cvFlexSec');
  if (!cvs || cvs._secHoverAttached) return;
  cvs._secHoverAttached = true;

  function getYfromEvent(e) {
    if (!fSecDiagState) return null;
    const rect = cvs.getBoundingClientRect();
    const my   = (e.clientY - rect.top) * (cvs.height / rect.height) / (window.devicePixelRatio||1);
    const { yBot, secH, H_tot } = fSecDiagState;
    // Convert pixel y → fiber y (0=bottom, H_tot=top)
    const yf = (yBot - my) / (secH / H_tot);
    if (yf < -H_tot*0.1 || yf > H_tot*1.1) return null;
    return Math.max(0, Math.min(H_tot, yf));
  }

  function showHoverTip(e) {
    const st = fSecDiagState;
    if (!st) return;
    const yf = getYfromEvent(e);
    if (yf === null) { removeHoverTip(); return; }

    const { props, seg, M_at_x, V_at_x, scan, scanI, yRef_c, sigma_N } = st;
    const y_from_centroid = yf - props.yc;
    const n_hover = fNatY(seg, yRef_c + yf);
    const sigma_SI = n_hover * ((props.Ix > 0 ? -M_at_x * y_from_centroid / props.Ix : 0) + (sigma_N || 0));
    const sigma_u  = fStressFromSI(sigma_SI);

    // τ at yf: find closest scan point
    let tau_SI = 0;
    if (scan && scan.y_arr.length > 1 && scanI > 0) {
      const yg_target = yRef_c + yf;
      let minD = Infinity, idx = 0;
      scan.y_arr.forEach((yg2, i) => {
        const d = Math.abs(yg2 - yg_target);
        if (d < minD) { minD = d; idx = i; }
      });
      tau_SI = Math.abs(V_at_x) * scan.QoB_arr[idx] / scanI;
    }
    const tau_u = fStressFromSI(tau_SI);

    let tip = document.getElementById('fSecTip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'fSecTip';
      tip.style.cssText = 'position:absolute;pointer-events:none;background:rgba(15,18,26,0.95);border:1px solid rgba(240,160,96,0.4);border-radius:7px;padding:6px 10px;font-family:var(--mono);font-size:11px;z-index:100;white-space:nowrap;box-shadow:0 4px 16px rgba(0,0,0,0.5)';
      document.body.appendChild(tip);
    }
    const sigColor = sigma_SI > 0 ? '#f09090' : '#90b8f5';
    const yc_dist  = (y_from_centroid*100).toFixed(2);
    tip.innerHTML =
      `<span style="color:var(--txt3)">y = </span><span style="color:#f0a060">${(yf*100).toFixed(2)} cm</span>` +
      ` <span style="color:var(--txt3)">· Δy = </span><span style="color:var(--txt2)">${yc_dist} cm</span><br>` +
      `<span style="color:var(--txt3)">σ = </span><span style="color:${sigColor};font-weight:700">${sigma_u.toFixed(3)} ${fStressLabel()}</span>` +
      ` &nbsp;·&nbsp; ` +
      `<span style="color:var(--txt3)">τ = </span><span style="color:#f0a060;font-weight:700">${tau_u.toFixed(3)} ${fStressLabel()}</span>`;

    let tx = e.clientX + 14, ty = e.clientY - 20;
    if (tx + 240 > window.innerWidth) tx = e.clientX - 250;
    tip.style.left = tx + 'px'; tip.style.top = ty + 'px';

    drawFlexSectionCrosshair(yf);
  }

  function removeHoverTip() {
    const tip = document.getElementById('fSecTip');
    if (tip) tip.style.display = 'none';
    // Redraw without crosshair
    if (fSecDiagState) drawFlexSection(fSecDiagState.xPos);
  }

  cvs.addEventListener('mousemove', e => {
    const tip = document.getElementById('fSecTip');
    if (tip) tip.style.display = '';
    showHoverTip(e);
  });
  cvs.addEventListener('mouseleave', removeHoverTip);
  cvs.addEventListener('touchmove', e => { e.preventDefault(); showHoverTip(e.touches[0]); }, {passive:false});
}

function drawFlexSectionCrosshair(yf) {
  const st = fSecDiagState;
  if (!st) return;
  drawFlexSection(st.xPos);

  const cvs = document.getElementById('cvFlexSec');
  if (!cvs) return;
  const ctx = cvs.getContext('2d');
  const { yBot, sc, W, props, M_at_x, V_at_x,
          sigAxisX, sigRange, sig_max_abs, sigma_N,
          tauAxisX, tauRange, tauScale, scan, scanI, yRef_c } = st;

  const y_px = yBot - yf * sc;

  // σ at yf — flexión compuesta: N/A + M·(y−ȳ)/I
  const sigma_SI = (props.Ix > 0 ? M_at_x * (yf - props.yc) / props.Ix : 0) + (sigma_N || 0);
  const sig_px   = sigAxisX + (sigma_SI / sig_max_abs) * sigRange;

  // τ at yf: find closest scan point
  let tau_SI = 0;
  if (scan && scan.y_arr.length > 1 && scanI > 0) {
    const yg_target = yRef_c + yf;
    let minD = Infinity, idx = 0;
    scan.y_arr.forEach((yg2, i) => {
      const d = Math.abs(yg2 - yg_target);
      if (d < minD) { minD = d; idx = i; }
    });
    tau_SI = Math.abs(V_at_x) * scan.QoB_arr[idx] / scanI;
  }
  const tau_px = tauAxisX + (tau_SI / tauScale) * tauRange;

  ctx.save();
  // Horizontal crosshair across all 3 zones
  ctx.strokeStyle = 'rgba(245,200,66,0.55)';
  ctx.lineWidth = 1; ctx.setLineDash([3,3]);
  ctx.beginPath(); ctx.moveTo(0, y_px); ctx.lineTo(W, y_px); ctx.stroke();
  ctx.setLineDash([]);

  // Dot on σ curve (zone 1)
  ctx.beginPath(); ctx.arc(sig_px, y_px, 4, 0, Math.PI*2);
  ctx.fillStyle = sigma_SI > 0 ? '#f07070' : '#60b8f5';
  ctx.fill(); ctx.strokeStyle='#fff'; ctx.lineWidth=1; ctx.stroke();

  // Dot on τ curve (zone 2)
  ctx.beginPath(); ctx.arc(tau_px, y_px, 4, 0, Math.PI*2);
  ctx.fillStyle = '#f0a060';
  ctx.fill(); ctx.strokeStyle='#fff'; ctx.lineWidth=1; ctx.stroke();

  ctx.restore();
}

// ── FLEXION INIT ──────────────────────────────────────────────
function fInit() {
  fUndoStack.length = 0; fRedoStack.length = 0;
  fSegs.length = 0; fLoads.length = 0; fSupports.length = 0; fSid=0; fLid=0; fSpId=0;
  const id = ++fSid;
  fSegs.push({ id, xa:0, xb:1.0, secType:'rect', b:0.05, h:0.10, d:0.05, E: 200e9 }); // E in Pa
  // Push initial load directly without undo hook (fInit clears stacks)
  const L0 = fGetL(); const lid0 = ++fLid;
  fLoads.push({id:lid0, tipo:'pun', x:+(L0/2).toFixed(4), val:-1000});
  fRenderUnitPanel();
  fRenderSegs();
  fRenderLoads();
  fSupports.push({ id: ++fSpId, x: 0,       restrictV: true, restrictU: false, restrictTheta: false, kV: null, kTheta: null, deltaV: 0, deltaTheta: 0 });
  fSupports.push({ id: ++fSpId, x: fGetL(), restrictV: true, restrictU: false, restrictTheta: false, kV: null, kTheta: null, deltaV: 0, deltaTheta: 0 });
  fRenderSupports();
  fUpdateUndoUI();
  setTimeout(() => {
    fDrawSegBar(); drawBeamDiagram();
    // Share-link loading is handled centrally in main.js (loadFromHash).
  }, 80);
}

// ── GUARDAR / CARGAR PROYECTO ─────────────────────────────────
function fSaveProject() {
  const blob = new Blob([JSON.stringify(fGetProjectData(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'proyecto_flexion.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

function fLoadProject(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      const mErr = moduleMismatch(data, 'flexion');
      if (mErr) { fShowErr(mErr); return; }
      fApplyProjectData(data);
    }
    catch(err) {
      const box = document.getElementById('fErrBox');
      if (box) { box.textContent = 'Error al cargar: ' + err.message; box.style.display = 'block'; }
    }
  };
  reader.readAsText(file);
}

// ── COMPARTIR POR ENLACE ──────────────────────────────────────
function fGetProjectData() {
  const nEl = document.getElementById('fN');
  return {
    version: '3.5',
    module: 'flexion',
    segs: JSON.parse(JSON.stringify(fSegs)),
    loads: JSON.parse(JSON.stringify(fLoads)),
    supports: JSON.parse(JSON.stringify(fSupports)),
    sid: fSid, lid: fLid, spid: fSpId,
    n: nEl ? nEl.value : '40',
    units: { fUnitLen, fUnitE, fUnitSpan, fUnitForce, fUnitDefl, fUnitStress, fUnitDeltaV, fUnitDeltaR }
  };
}

function fApplyProjectData(data) {
  const err = validateImport(data, ['segs', 'loads', 'supports']);
  if (err) { fShowErr(err); return false; }
  fPushUndo();
  fSegs.length = 0;     safeObjArray(data, 'segs').forEach(sg => fSegs.push(sg));
  fLoads.length = 0;    safeObjArray(data, 'loads').forEach(l  => fLoads.push(l));
  fSupports.length = 0; safeObjArray(data, 'supports').forEach(sp => fSupports.push(sp));
  coerceNums(fSegs, ['xa', 'xb', 'b', 'h', 'd', 't', 'bf', 'tf', 'hw', 'tw', 'E', 'E2']);
  coerceNums(fLoads, ['x', 'xa', 'xb', 'val', 'va', 'vb', 'T_inf', 'T_sup', 'alpha']);
  coerceNums(fSupports, ['x', 'kV', 'kTheta', 'deltaV', 'deltaTheta']);
  fSid  = data.sid  || fSegs.reduce((m,s) => Math.max(m,s.id||0), 0);
  fLid  = data.lid  || fLoads.reduce((m,l) => Math.max(m,l.id||0), 0);
  fSpId = data.spid || fSupports.reduce((m,s) => Math.max(m,s.id||0), 0);
  const nEl = document.getElementById('fN');
  if (nEl && data.n) nEl.value = data.n;
  const u = data.units || {};
  // Unknown unit codes (hand-edited file or damaged link) keep the current unit.
  if (isUnitKey(_fLenFactor,    u.fUnitLen))    fUnitLen    = u.fUnitLen;
  if (isUnitKey(_fEFactor,      u.fUnitE))      fUnitE      = u.fUnitE;
  if (isUnitKey(_fSpanFactor,   u.fUnitSpan))   fUnitSpan   = u.fUnitSpan;
  if (isUnitKey(_fForceFactor,  u.fUnitForce))  fUnitForce  = u.fUnitForce;
  if (isUnitKey(_fDeflFactor,   u.fUnitDefl))   fUnitDefl   = u.fUnitDefl;
  if (isUnitKey(_fStressFactor, u.fUnitStress)) fUnitStress = u.fUnitStress;
  if (isUnitKey(_fDeltaVFactor, u.fUnitDeltaV)) fUnitDeltaV = u.fUnitDeltaV;
  if (isUnitKey(_fDeltaRFactor, u.fUnitDeltaR)) fUnitDeltaR = u.fUnitDeltaR;
  fLastSolveData = null;
  Object.keys(fCharts).forEach(k => { if (fCharts[k]) { fCharts[k].destroy(); fCharts[k] = null; } });
  fRenderUnitPanel(); fRenderSegs(); fRenderLoads(); fRenderSupports();
  fUpdateUndoUI();
  setTimeout(() => { fDrawSegBar(); drawBeamDiagram(); fSolveUI(); }, 150);
  return true;
}

function fShareLink() {
  const err = e => { fShowErr('No se pudo copiar el enlace: ' + e.message); setTimeout(() => fShowErr(''), 4000); };
  try { shareProject('flexion', fGetProjectData(), 'fShareBtn', err); } catch(e) { err(e); }
}

// ── EXPORTAR RESULTADOS (CSV) ─────────────────────────────────
function fExportCSV() {
  if (!fLastSolveData) { fShowErr('Calcula primero para exportar resultados.'); setTimeout(() => fShowErr(''), 3500); return; }
  const d = fLastSolveData, nN = d.nEl + 1;
  const header = ['x [m]', `v [${fDeflLabel()}]`, 'theta [mrad]', `M [${fMomentLabel()}]`, `sigma [${fStressLabel()}]`];
  const rows = [];
  for (let i = 0; i < nN; i++) {
    rows.push([
      (d.xN ? d.xN[i] : i * d.le).toFixed(6),
      fDeflFromSI(d.v_nodes[i]).toFixed(6),
      (d.th_nodes[i] * 1000).toFixed(6),
      fMomentFromSI(d.M_nodes[i]).toFixed(6),
      d.sigma_crit_nodes ? fStressFromSI(d.sigma_crit_nodes[i]).toFixed(6) : '',
    ]);
  }
  downloadText('resultados_flexion.csv', toCSV(header, rows), 'text/csv');
}

// ── EXPORTAR RESULTADOS (PNG) ─────────────────────────────────
function fExportPNG() {
  if (!fLastSolveData) { fShowErr('Calcula primero para exportar resultados.'); setTimeout(() => fShowErr(''), 3500); return; }
  const L = fLastSolveData.L || 0;
  exportResultsPNG({
    title: 'MM1 FEM Libre v3.5 — Flexión Simple FEM',
    subtitle: `L = ${fSpanFmt(L)} ${fUnitSpan}  ·  ${fSegs.length} segmento(s)  ·  ${fLoads.length} carga(s)  ·  ${fSupports.length} apoyo(s)`,
    accent: '#60b8f5',
    headerTint: 'rgba(96,184,245,0.08)',
    diagramId: 'cvBeam', diagramH: 160,
    chartIds: ['fcQ','fcV2','fcV','fcTheta','fcM','fcTau','fcSig','fcN','fcRas'], charts: fCharts,
    metrics: { rowId: 'fMrow', itemSel: '.mc', lblSel: '.mc-lbl', valSel: '.mc-val', spacing: 145 },
    filename: 'resultados_fem.png',
  });
}

window.addEventListener('resize', () => {
  fDrawSegBar();
  drawBeamDiagram();
});
