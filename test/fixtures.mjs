import {buildDeviceSyncPayload} from '../legacy/src/utils/multiDeviceSync.ts'
export const profile={owner:'test@example.invalid',shopId:'sandbox'}
export const at='2026-12-31T10:00:00+05:00'
export const milk={id:'m',name:'Молоко',quantity:2,maxQuantity:10,salePrice:12,purchasePrice:9,
  aiDescription:'',imageDataUrl:'',updatedAt:at}
export const plan={id:'p',productId:'m',name:'Молоко',purchasePrice:9,salePrice:12,createdAt:at}
export function fixture({products=[milk],movements=[],shoppingNotes=[plan]}={}) {
  const data=buildDeviceSyncPayload({products,movements,shoppingNotes,deviceId:'one',deviceName:'Test',
    tombstones:{products:{},notes:{},movements:{}}})
  return {...profile,data:{...data,updatedAt:at}}
}
