/*
  文件名：engine/earth.js
  描述：可复用的「地球」工厂。基于共享 NASA 真实纹理生成带大气层光晕的地球，
        可选地轴/极点、地名标记与地轴倾角，供各科普主题统一调用。
  依赖：THREE（engine/three.min.js）、window.KP_EARTH_TEXTURE（assets/textures/earth.js）
  用法：var eo = KP.createEarth(THREE, {radius:2.2, tilt:0.41, markers:true});
        scene.add(eo.group); // eo.earth 为自转主体，对 eo.earth.rotation.y 赋值即可自转
*/
(function(global){
'use strict';
var KP = global.KP || (global.KP = {});

/**
 * 在 2D 画布上绘制一个五角星（用于在地球纹理上标记地点）
 * @param {CanvasRenderingContext2D} ctx 画布上下文
 * @param {number} cx 圆心 x
 * @param {number} cy 圆心 y
 * @param {number} r 外接半径
 * @param {string} color 填充色
 */
function drawStar(ctx,cx,cy,r,color){
  ctx.beginPath();
  for(var i=0;i<10;i++){
    var ang=Math.PI/5*i-Math.PI/2, rr=i%2===0?r:r*0.4;
    var px=cx+Math.cos(ang)*rr, py=cy+Math.sin(ang)*rr;
    if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
  }
  ctx.closePath();ctx.fillStyle=color;ctx.fill();
  ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
}

/**
 * 生成地球纹理：先用临时底色占位，异步加载共享 NASA 纹理后绘制；
 * 若 markers 为真，再叠加赤道线、南北回归线、中国红星、澳大利亚黄星。
 * @param {Object} THREE three.js 命名空间
 * @param {boolean} markers 是否叠加地名标记与纬线
 * @return {THREE.CanvasTexture}
 */
function makeEarthTexture(THREE, markers){
  var c=document.createElement('canvas');c.width=2048;c.height=1024;
  var x=c.getContext('2d');
  /* 临时海洋底色（真实纹理加载前显示）*/
  var g=x.createLinearGradient(0,0,0,1024);
  g.addColorStop(0,'#0d3b5c');g.addColorStop(0.5,'#1e6fa8');g.addColorStop(1,'#0d3b5c');
  x.fillStyle=g;x.fillRect(0,0,2048,1024);
  var t=new THREE.CanvasTexture(c);t.needsUpdate=true;
  /* 异步加载共享 NASA 真实纹理 */
  if(global.KP_EARTH_TEXTURE){
    var img=new Image();
    img.onload=function(){
      x.drawImage(img,0,0,2048,1024);
      if(markers){
        /* 赤道线 */
        x.strokeStyle='rgba(255,255,100,0.3)';x.lineWidth=3;
        x.beginPath();x.moveTo(0,512);x.lineTo(2048,512);x.stroke();
        /* 南北回归线（纬度约 ±23.5°）*/
        x.strokeStyle='rgba(255,200,100,0.2)';x.lineWidth=2;
        x.beginPath();x.moveTo(0,512-1024*0.208);x.lineTo(2048,512-1024*0.208);x.stroke();
        x.beginPath();x.moveTo(0,512+1024*0.208);x.lineTo(2048,512+1024*0.208);x.stroke();
        /* 中国（东经约105、北纬约35）红色五角星 */
        drawStar(x,1621,313,20,'#e74c3c');
        /* 澳大利亚（东经约135、南纬约25）黄色五角星 */
        drawStar(x,1792,654,18,'#f1c40f');
      }
      t.needsUpdate=true;
    };
    img.src=global.KP_EARTH_TEXTURE;
  }
  return t;
}

/**
 * 经纬度 → 地球本地 3D 坐标。
 * 说明：本转换与纹理五角星的贴图像素位置严格对应（标准等距柱状投影 + Three.js SphereGeometry 默认 UV），
 *   保证 3D 红点 mesh 与纹理上的五角星视觉重合。原理：u=(lon+180)/360，v=(90-lat)/180，
 *   再按 SphereGeometry 的顶点公式 x=-R·cos(φ)·sin(θ), y=R·cos(θ), z=R·sin(φ)·sin(θ) 换算。
 * @param {number} R 地球半径
 * @param {number} latDeg 纬度（北纬为正）
 * @param {number} lonDeg 经度（东经为正）
 * @return {{x:number,y:number,z:number}} earth 本地坐标系下的位置
 */
function latLonToLocal(R, latDeg, lonDeg){
  var u=(lonDeg+180)/360;
  var vLat=(90-latDeg)/180;
  var phi=u*Math.PI*2;
  var theta=vLat*Math.PI;
  return {
    x:-R*Math.cos(phi)*Math.sin(theta),
    y: R*Math.cos(theta),
    z: R*Math.sin(phi)*Math.sin(theta)
  };
}

/**
 * 创建可复用地球。
 * @param {Object} THREE three.js 命名空间
 * @param {Object} [opts] 配置项
 * @param {number} [opts.radius=2.2] 地球半径
 * @param {number} [opts.tilt=0] 地轴倾角（弧度），施加在返回的 group 上
 * @param {boolean|Object} [opts.markers=false] 纹理标记：
 *   true = 叠加赤道线/回归线/中国红星/澳大利亚黄星；
 *   对象形式 {stars:boolean, dots:Array} 可同时配置纹理五角星与 3D 红点
 * @param {Array<{lat:number,lon:number,color?:number,size?:number,label?:string}>} [opts.markers.dots]
 *   3D 红点列表（作为 earth 子级，随自转一起动，与纹理五角星重合）。color 默认 0xff3333，size 默认 R*0.06
 * @param {boolean} [opts.atmosphere=true] 是否添加大气层光晕
 * @param {boolean} [opts.axis=false] 是否添加红色地轴与南北极球
 * @return {{group:THREE.Group, earth:THREE.Mesh, atmosphere:(THREE.Mesh|null), axis:(THREE.Mesh|null), np:(THREE.Mesh|null), sp:(THREE.Mesh|null), dots:Array<{mesh:THREE.Mesh,glow:THREE.Mesh}>}}
 *   group 已按 tilt 倾斜；earth 为自转主体（对 earth.rotation.y 赋值即可自转）；dots 为 3D 红点（mesh 可设 userData，glow 用于脉动动画）。
 */
function createEarth(THREE, opts){
  opts=opts||{};
  var R=opts.radius!=null?opts.radius:2.2;
  /* markers 兼容 boolean 与对象两种形式 */
  var mCfg=opts.markers;
  var starsOn=(mCfg===true)||(mCfg&&mCfg.stars===true);
  var dotsCfg=(mCfg&&Array.isArray(mCfg.dots))?mCfg.dots:[];
  var group=new THREE.Group();
  if(opts.tilt)group.rotation.z=opts.tilt;

  var earth=new THREE.Mesh(
    new THREE.SphereGeometry(R,64,64),
    new THREE.MeshPhongMaterial({map:makeEarthTexture(THREE,starsOn),shininess:15,specular:0x222222})
  );
  earth.userData={type:'earth'};
  group.add(earth);

  var atmosphere=null;
  if(opts.atmosphere!==false){
    atmosphere=new THREE.Mesh(new THREE.SphereGeometry(R+0.12,64,64),
      new THREE.MeshBasicMaterial({color:0x4488ff,transparent:true,opacity:0.12,side:THREE.BackSide}));
    group.add(atmosphere);
    group.add(new THREE.Mesh(new THREE.SphereGeometry(R+0.28,64,64),
      new THREE.MeshBasicMaterial({color:0x66aaff,transparent:true,opacity:0.06,side:THREE.BackSide})));
  }

  var axis=null,np=null,sp=null;
  if(opts.axis){
    axis=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,R*2.95,8),
      new THREE.MeshBasicMaterial({color:0xff4444,transparent:true,opacity:0.85}));
    group.add(axis);
    np=new THREE.Mesh(new THREE.SphereGeometry(R*0.1,16,16),new THREE.MeshBasicMaterial({color:0xff2222}));
    np.position.y=R*1.45;group.add(np);
    sp=new THREE.Mesh(new THREE.SphereGeometry(R*0.1,16,16),new THREE.MeshBasicMaterial({color:0x22aaff}));
    sp.position.y=-R*1.45;group.add(sp);
  }

  /* 3D 红点：作为 earth 子级，位置与纹理五角星重合，随自转一起动 */
  var dots=[];
  dotsCfg.forEach(function(d){
    var size=d.size!=null?d.size:R*0.06;
    var color=d.color!=null?d.color:0xff3333;
    var mesh=new THREE.Mesh(new THREE.SphereGeometry(size,16,16),new THREE.MeshBasicMaterial({color:color}));
    mesh.position.copy(latLonToLocal(R+size*0.6, d.lat, d.lon));
    mesh.userData={type:d.label||'marker', lat:d.lat, lon:d.lon};
    var glow=new THREE.Mesh(new THREE.SphereGeometry(size*1.8,16,16),
      new THREE.MeshBasicMaterial({color:color,transparent:true,opacity:0.4}));
    mesh.add(glow);
    earth.add(mesh);
    dots.push({mesh:mesh, glow:glow});
  });

  return {group:group,earth:earth,atmosphere:atmosphere,axis:axis,np:np,sp:sp,dots:dots};
}

KP.createEarth=createEarth;
})(window);
