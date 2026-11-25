async function DaoBladeArtAudit066({check, until, proof}) {
  const result = proof.artAudit = {};
  const shots = window.__audit066Shots = [];
  async function preview(name, ready, inspect) {
    const frame = document.createElement('iframe');
    frame.src = '/static/' + name + '.html';
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9999;background:#101825';
    document.body.append(frame);
    try {
      await until(() => frame.contentDocument && ready(frame.contentDocument), name + ' ready');
      const doc = frame.contentDocument, view = frame.contentWindow;
      const repaint = () => new Promise(resolve => view.requestAnimationFrame(() => view.requestAnimationFrame(resolve)));
      const set = (id, value, type = 'change') => {
        const element = doc.getElementById(id);
        element.value = value;
        element.dispatchEvent(new Event(type, {bubbles: true}));
      };
      return await inspect(doc, view, repaint, set);
    } finally { frame.remove(); }
  }

  function contact(columns, rows, name) {
    const canvas = document.createElement('canvas');
    canvas.width = columns * 182;
    canvas.height = rows * 166;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#121d2a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    return {
      add(source, col, row, label, crop) {
        const x = col * 182, y = row * 166;
        ctx.fillStyle = '#fff3d5';
        ctx.font = '15px sans-serif';
        ctx.fillText(label, x + 5, y + 17);
        const scale = Math.min(172 / crop[2], 138 / crop[3]);
        const w = crop[2] * scale, h = crop[3] * scale;
        ctx.drawImage(source, ...crop, x + 5 + (172 - w)/2, y + 22 + (138 - h)/2, w, h);
      },
      save() { shots.push({name,png:canvas.toDataURL('image/png')}); },
    };
  }

  result.character = await preview('character-preview',
    doc => doc.getElementById('art-status')?.textContent.includes('PNG 已就绪'),
    async (doc, view, repaint, set) => {
      const canvas = doc.getElementById('art-canvas'), ctx = canvas.getContext('2d');
      const manifest = view.DaoBladeCharacterArt.renderer.manifest, weapon = manifest.weapon;
      const draw = ctx.drawImage.bind(ctx), fill = ctx.fillRect.bind(ctx);
      let frameTrace = {};
      const point = (x,y) => ctx.getTransform().transformPoint({x,y});
      ctx.fillRect = (x,y,w,h) => {
        if (w === canvas.width && h === canvas.height) frameTrace = {grips:[], markers:[], feet:[]};
        if (w === 3 && h === 3 && ctx.fillStyle === '#ffce69') frameTrace.markers.push(point(x+1,y+1));
        if (w === 3 && h === 3 && ctx.fillStyle === '#7cffe0') frameTrace.feet.push(point(x+1,y+1));
        return fill(x,y,w,h);
      };
      ctx.drawImage = (image, ...args) => {
        if (image.src.endsWith(weapon.src)) frameTrace.grips.push(point(args[0]+weapon.grip[0],args[1]+weapon.grip[1]));
        return draw(image,...args);
      };
      doc.getElementById('art-anchors').checked = true;
      const actions = ['slash1','slash2','slash3','block','parry','counter','qi'];
      const labels = ['第一剑','第二剑','第三剑','格挡','精准格挡','反击','剑气'];
      const sheet = contact(4, 4, 'character');
      const poses = [];
      for (const [position, action] of actions.entries()) {
        const clip = manifest.clips[action];
        for (const [side, face, bg] of [[0,1,'fire'],[1,-1,'paper']]) {
          set('art-action',action);
          set('art-facing',String(face));
          set('art-background',bg);
          set('art-phase','0','input');
          const frames = [];
          const corrections = [];
          for (let index=0; index<clip.frameCount; index++) {
            if (index) doc.getElementById('art-step').click();
            await repaint();
            const shown = +doc.getElementById('art-status').dataset.frameIndex;
            frames.push(shown);
            check(shown === index, action + ' preview reaches frame ' + index);
            const {grips, feet, markers} = frameTrace;
            check(grips.length === 2 && feet.length === 2 && markers.length === 2, action + ' draws two anchored previews');
            let markerError = 0;
            for (const [scaleIndex, [x,y,scale]] of [[170,300,1],[620,400,3]].entries()) {
              const [hx,hy] = clip.frames[index].hand, [fx,fy] = manifest.foot;
              const grip = grips[scaleIndex], marker = markers[scaleIndex], foot = feet[scaleIndex];
              check(Math.hypot(grip.x-x-face*(hx-fx)*scale,grip.y-y-(hy-fy)*scale)<.15, action + ' drawn sword grip matches frame');
              check(Math.hypot(foot.x-x,foot.y-y)<.15, action + ' foot stays at reference');
              markerError = Math.max(markerError, Math.hypot(grip.x-marker.x,grip.y-marker.y)/scale);
            }
            if (markerError > .5) corrections.push({frame:index+1,error_px:+markerError.toFixed(2)});
            if (index === Math.min(1,clip.frameCount-1)) {
              const cell = position*2+side;
              sheet.add(canvas,cell%4,Math.floor(cell/4),labels[position]+' '+(face===1?'右 暗':'左 亮')+' #'+(index+1),
                [460,125,320,320]);
            }
          }
          poses.push({action,face,background:bg,frames:frames.map(index=>index+1),guideOffset:corrections});
        }
      }
      sheet.save();
      return poses;
    });

  result.effects = await preview('combat-fx-preview',
    doc => doc.getElementById('status')?.textContent.includes('帧'),
    async (doc, view, repaint, set) => {
      const response = await fetch('/static/sprites/effects/manifest.json'), manifest = await response.json();
      const effects = [];
      const canvas = doc.getElementById('view'), sheet = contact(5,3,'effects');
      const types = ['sword-slash','hit-spark','parry'];
      const elements = ['metal','wood','water','fire','earth'];
      for (const [row, type] of types.entries()) {
        for (const [column, element] of elements.entries()) {
          const key = type+'-'+element, spec = manifest.effects[key];
          const variants = [];
          for (const [face, bg] of [[1,'#17243a'],[-1,'#ddd2b8']]) {
            set('effect',type);
            set('element',element);
            set('face',String(face));
            set('bg',bg);
            set('progress','0','input');
            const frames = [];
            for (let index = 0; index < spec.frames.length; index++) {
              if (index) doc.getElementById('step').click();
              await repaint();
              const label = doc.getElementById('status').textContent;
              check(label.startsWith(key+' '),'correct effect loads '+key);
              frames.push(+label.match(/第(\d+)\//)[1]);
              if (index === Math.floor(spec.frames.length*.25) && face===1)
                sheet.add(canvas,column,row,element+' '+['斩击','命中','精准挡'][row],[169,249,125,100]);
            }
            variants.push({face,background:bg,expected:spec.frames.length,unique:new Set(frames).size,
              missing:Array.from({length:spec.frames.length},(_,i)=>i+1).filter(n=>!frames.includes(n))});
          }
          effects.push({key,variants});
        }
      }
      sheet.save();
      return effects;
    });

  result.monsters = await preview('world-art-preview',
    doc => doc.getElementById('art-status')?.textContent.includes('50/50'),
    async (doc, view, repaint, set) => {
      const canvas = doc.getElementById('preview'), ctx = canvas.getContext('2d');
      const draw = ctx.drawImage.bind(ctx), fill = ctx.fillRect.bind(ctx);
      let trace;
      ctx.fillRect = (x,y,w,h) => {
        if (w===960&&h===540) trace = {drawn:[], warning:0};
        if (ctx.fillStyle === '#091426' && w===14 && h===20) trace.warning++;
        return fill(x,y,w,h);
      };
      ctx.drawImage = (image,...args) => {
        trace.drawn.push(image.src);
        return draw(image,...args);
      };
      const sheet=contact(3,4,'monsters'), results=[];
      for (const [row, [family, prefix]] of [['guard',''],['special','dash_'],['ranged','cast_'],['boss','heavy_']].entries()) {
        set('family',family);
        for (const [column, phase] of ['windup','strike','recover'].entries()) {
          const action = prefix+phase;
          set('action',action);
          set('frame','0','input');
          for (const [face, light] of [[1,'-1'],[-1,'1']]) {
            set('face',String(face));
            set('light',light);
            await repaint();
            const src=view.DaoBladeWorldAssets.shared.manifest.families['fire-'+family].src;
            check(trace.drawn.some(path=>path.endsWith(src)),family+' body drawn');
            check(trace.warning === (phase === 'windup'?2:0),family+' warning only in windup');
            if(face===1)sheet.add(canvas,column,row,family+' '+phase,[305,330,170,147]);
            results.push({family,action,face,light,frame:1,warningBadges:trace.warning});
          }
        }
      }
      sheet.save();
      return results;
    });
}
