import React, {createContext} from 'react';
import {View} from 'react-native';
import colors from '../../artifacts/mobile/constants/colors';
export const I18nContext=createContext({isRTL:true});
export const useI18n=()=>({language:new URLSearchParams(location.search).get('language')==='en'?'en':'ar',isRTL:new URLSearchParams(location.search).get('language')!=='en',fonts:{regular:'Tajawal',medium:'Tajawal Medium',semiBold:'Tajawal Medium',bold:'Tajawal Bold'},t:(key:string)=>key});
export const useColors=()=>({...colors.light,spacing:8,inputRadius:14,cardRadius:19,modalRadius:20,pilot2:false});
export const useRouter=()=>({push:(path:string)=>{(window as any).__presentationAction=path;},back(){}});
export const useScreenInsets=()=>({top:0,bottom:24,left:0,right:0});
export const useSafeAreaInsets=()=>({top:0,bottom:24,left:0,right:0});
export const useAppMotion=()=>({animate:false,reducedMotion:true});
const reviewResources={media:{access:{assertActive(){},assertUri(){}},createIndexedDbWebAttachmentBlobStore:()=>({})}}; export const useUserData=()=>reviewResources;
export async function resolveWebAttachmentImageSources(items:any[]){if(new URLSearchParams(location.search).get('media')==='error')throw Error('DEMO_IMAGE_UNAVAILABLE');return{sources:Object.fromEntries(items.map(item=>[item.id,'./property-presentation-sample.png'])),revoke(){}};}
export const VideoCover=()=> <View/>;
export const FeedbackPressable=({onLongPress,...props}:any)=>{const {Pressable}=require('react-native');return <Pressable {...props}/>;};
export default function Svg({children,...props}:any){return <svg {...props}>{children}</svg>;}
export const Path=(props:any)=><path {...props}/>;
const icons:Record<string,string>={
 'map-pin':'M21 10c0 7-9 12-9 12S3 17 3 10a9 9 0 1 1 18 0z M15 10a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
 image:'M3 3h18v18H3z M3 16l5-5 4 4 4-6 5 6 M9 7h.01',
 'more-horizontal':'M5 12h.01 M12 12h.01 M19 12h.01',
 'chevron-left':'M15 18l-6-6 6-6','chevron-right':'M9 18l6-6-6-6',
 user:'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2 M16 5a4 4 0 1 1-8 0a4 4 0 1 1 8 0',
 home:'M3 10l9-8 9 8 M5 9v13h14V9 M9 22v-8h6v8',
 x:'M5 5l14 14 M19 5L5 19',
 'share-2':'M18 8a3 3 0 1 0 0-6a3 3 0 1 0 0 6 M6 15a3 3 0 1 0 0-6a3 3 0 1 0 0 6 M18 22a3 3 0 1 0 0-6a3 3 0 1 0 0 6 M8 10l7-4 M8 14l7 4',
 'maximize-2':'M15 3h6v6 M21 3l-7 7 M3 15v6h6 M3 21l7-7',
 'file-text':'M6 2h8l4 4v16H6z M10 12h5 M10 16h5',
};
export const Feather=({name,size=20,color='currentColor',...props}:any)=><svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={props.style}><path d={icons[name]||'M4 12h16 M12 4v16'}/></svg>;
