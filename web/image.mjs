// Decode a local image and keep only a small compressed copy.
export async function compressImageFile(file,maxSide=480,quality=0.72){
  if(!file||file.size===0)throw Error('Пустое изображение.')
  if(file.size>32*1024*1024)throw Error('Фото слишком большое. Выберите меньший снимок.')
  const url=URL.createObjectURL(file)
  try{
    const img=new Image()
    img.src=url
    await img.decode()
    if(!img.naturalWidth||!img.naturalHeight)throw Error('Не удалось обработать изображение.')
    const scale=Math.min(1,maxSide/Math.max(img.naturalWidth,img.naturalHeight))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
    const ctx=canvas.getContext('2d')
    if(!ctx)throw Error('Не удалось обработать изображение.')
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
    return {dataUrl:canvas.toDataURL('image/jpeg',quality),mimeType:'image/jpeg'}
  }finally{URL.revokeObjectURL(url)}
}
