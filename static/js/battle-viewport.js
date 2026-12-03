"use strict";
(function(root){
  function calculate(width,height,camera,worldWidth,dpr=1,baseWidth=960){
    const scale=Math.min(width/baseWidth,height/(baseWidth*9/16)),w=width/scale,h=height/scale;
    return {scale,w,h,y:(h-540)*.65,camera:Math.max(0,Math.min(Math.max(0,worldWidth-w),camera-(w-baseWidth)*.42)),
      pixels:Math.min(2,Math.max(1,dpr)),width,height};
  }
  root.DaoBladeViewport={calculate};if(typeof module!=='undefined')module.exports=root.DaoBladeViewport;
})(globalThis);
