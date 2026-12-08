import React from 'react';import {createRoot} from 'react-dom/client';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {RoomRecords} from './apps/mobile/src/components/RoomRecords';
import {FriendStatsScreen} from './apps/mobile/src/screens/FriendStatsScreen';
const params=new URLSearchParams(location.search),n=params.get('value')||'9099999999909000';
const room={todayResults:{date:'2026-12-07',players:[{playerId:'a',nickname:'큰 양수',hands:91000,wins:45000,netChipsText:n},{playerId:'b',nickname:'큰 음수',hands:91000,wins:46000,netChipsText:'-'+n},{playerId:'c',nickname:'정상 기록',hands:2,wins:1,netChips:17}]}};
createRoot(document.getElementById('root')).render(<SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:innerWidth,height:innerHeight},insets:{top:0,bottom:0,left:0,right:0}}}>{params.get('screen')==='friend'?<FriendStatsScreen friendId="00000000-0000-0000-0000-000000000002" name="친구" firstAccountId="a" secondAccountId="b" onClose={()=>{}}/>:<RoomRecords room={room}/>}</SafeAreaProvider>);
