import {getStore} from '@netlify/blobs';
import {Dictionary} from '../../src/word-chain/core.mjs';
import {createWordHandler} from '../lib/word-chain-handler.mjs';
import data from '../lib/word-chain-data.json' with {type:'json'};
if(data.fixture||data.words.length<100000)throw new Error('Incomplete word-chain dictionary');
const dict=new Dictionary(data.words);
export default createWordHandler(()=>getStore({name:'word-chain-v2-10',consistency:'strong'}),dict);
export const config={path:'/api/word-chain-leaderboard'};
