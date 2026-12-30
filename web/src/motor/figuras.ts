import type { Punto } from '../tipos'
export const NOMBRES=['Círculo','Cuadrado','Triángulo','Estrella','Hexágono','Corazón','Árbol','Casa','Carro','Sol','Nube','Flor'] as const
export type NombreFigura=typeof NOMBRES[number]
const poli=(ctx:CanvasRenderingContext2D,p:Punto[],color:string)=>{ctx.fillStyle=color;ctx.beginPath();p.forEach((v,i)=>i?ctx.lineTo(v.x,v.y):ctx.moveTo(v.x,v.y));ctx.closePath();ctx.fill();ctx.stroke()}
const regular=(n:number,r=1,ini=-Math.PI/2)=>Array.from({length:n},(_,i)=>({x:r*Math.cos(ini+Math.PI*2*i/n),y:r*Math.sin(ini+Math.PI*2*i/n)}))
export function dibujarFigura(ctx:CanvasRenderingContext2D,nombre:NombreFigura,cx:number,cy:number,tam:number,angulo=0){ctx.save();ctx.translate(cx,cy);ctx.rotate(angulo);ctx.scale(tam,tam);ctx.strokeStyle='#202020';ctx.lineWidth=Math.max(.025,1/Math.max(tam,1));ctx.lineJoin='round'
  const p=(pts:Punto[],c:string)=>poli(ctx,pts,c),c=(x:number,y:number,r:number,col:string)=>{ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke()}
  if(nombre==='Círculo')c(0,0,1,'#2882e6')
  if(nombre==='Cuadrado')p([{x:-.85,y:-.85},{x:.85,y:-.85},{x:.85,y:.85},{x:-.85,y:.85}],'#e13c3c')
  if(nombre==='Triángulo')p([{x:0,y:-1},{x:.95,y:.75},{x:-.95,y:.75}],'#46af3c')
  if(nombre==='Estrella')p(Array.from({length:10},(_,i)=>{const r=i%2? .45:1,a=-Math.PI/2+i*Math.PI/5;return{x:r*Math.cos(a),y:r*Math.sin(a)}}),'#facd28')
  if(nombre==='Hexágono')p(regular(6,1,0),'#8c46be')
  if(nombre==='Corazón'){const pts:Punto[]=[];for(let i=0;i<60;i++){const a=Math.PI*2*i/60;pts.push({x:16*Math.sin(a)**3/17,y:(-(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))+2)/17})}p(pts,'#e13c3c')}
  if(nombre==='Árbol'){p([{x:-.15,y:.25},{x:.15,y:.25},{x:.15,y:1},{x:-.15,y:1}],'#824b28');c(-.35,0,.42,'#287d32');c(.35,0,.42,'#287d32');c(0,-.4,.5,'#46af3c')}
  if(nombre==='Casa'){p([{x:-.7,y:-.1},{x:.7,y:-.1},{x:.7,y:1},{x:-.7,y:1}],'#ebd2a5');p([{x:-.9,y:-.1},{x:0,y:-.95},{x:.9,y:-.1}],'#e13c3c');p([{x:-.18,y:.45},{x:.18,y:.45},{x:.18,y:1},{x:-.18,y:1}],'#824b28');c(.44,.28,.16,'#8cd7fa');c(-.44,.28,.16,'#8cd7fa')}
  if(nombre==='Carro'){p([{x:-1,y:0},{x:1,y:0},{x:1,y:.45},{x:-1,y:.45}],'#e13c3c');p([{x:-.55,y:0},{x:-.35,y:-.42},{x:.38,y:-.42},{x:.62,y:0}],'#e13c3c');c(-.55,.48,.24,'#222');c(.55,.48,.24,'#222');c(-.55,.48,.1,'#969696');c(.55,.48,.1,'#969696')}
  if(nombre==='Sol'){for(let i=0;i<8;i++){const a=i*Math.PI/4;p([{x:.62*Math.cos(a-.22),y:.62*Math.sin(a-.22)},{x:Math.cos(a),y:Math.sin(a)},{x:.62*Math.cos(a+.22),y:.62*Math.sin(a+.22)}],'#fa8c1e')}c(0,0,.55,'#facd28')}
  if(nombre==='Nube'){ctx.strokeStyle='transparent';c(-.5,.15,.35,'#fafafa');c(.5,.15,.35,'#fafafa');c(0,-.1,.5,'#fafafa');p([{x:-.5,y:.1},{x:.5,y:.1},{x:.5,y:.5},{x:-.5,y:.5}],'#fafafa');ctx.strokeStyle='#202020';ctx.beginPath();ctx.ellipse(0,.08,1,.55,0,0,Math.PI*2);ctx.stroke()}
  if(nombre==='Flor'){p([{x:-.06,y:-.1},{x:.06,y:-.1},{x:.06,y:1},{x:-.06,y:1}],'#46af3c');for(let i=0;i<5;i++){const a=i*Math.PI*2/5-Math.PI/2;c(.33*Math.cos(a),-.35+.33*Math.sin(a),.24,'#f06eaf')}c(0,-.35,.18,'#facd28')}
  ctx.restore()
}
