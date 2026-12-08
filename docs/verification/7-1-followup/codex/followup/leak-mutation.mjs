import {HoldemHand} from './apps/server/src/holdem/hand.ts';
const original=HoldemHand.prototype.viewFor;
HoldemHand.prototype.viewFor=function(id){const v=original.call(this,id);if(v.board.length===4 && v.runout?.playerId==='1') {switch(process.env.MUTATION){case 'board':v.board.push('13d');break;case 'runout':v.runout.card='13d';break;case 'hole':v.players[1].cards=['13d','14h'];break;case 'nested':v.extra={nested:[{card:'13d'}]};break;case 'loser-extra':if(id==='1')v.extra=['13d'];break;}}return v;};
