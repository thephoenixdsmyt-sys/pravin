import {describe,expect,it} from 'vitest';
import {priceLabel,toPaise} from '../../src/domain';
describe('Prices in integer paise',()=>{
 it('keeps decimal places exactly',()=>{expect(toPaise('299.99')).toBe(29999);expect(toPaise(' 45.1 ')).toBe(4510);});
 it('rejects invalid or excessive amounts',()=>{for(const value of ['','-1','2.001','1e4','1000000.01'])expect(()=>toPaise(value)).toThrow();});
 it('formats INR amounts',()=>{expect(priceLabel(0)).toBe('Free');expect(priceLabel(1050)).toContain('10.50');});
});
