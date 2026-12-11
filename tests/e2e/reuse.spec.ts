import {test,expect} from '@playwright/test';
test('landing, filters and responsive layout',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Give waste a second life.'})).toBeVisible();
 await page.getByRole('link',{name:'Explore marketplace'}).click();
 await expect(page.getByRole('heading',{name:'Marketplace',exact:true})).toBeVisible();
 await page.getByRole('searchbox',{name:'Search materials'}).fill('wood');
 await page.getByRole('button',{name:'Apply filters'}).click();
 await expect(page).toHaveURL(/q=wood/);
 expect(await page.locator('body').evaluate(el=>el.scrollWidth<=window.innerWidth)).toBeTruthy();
});
test('legacy demo links redirect to the live marketplace',async({page})=>{
 await page.goto('/#/demo?code=legacy');
 await expect(page).toHaveURL(/#\/marketplace$/);
 await expect(page.getByRole('heading',{name:'Marketplace',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Try demo'})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Sample listings'})).toHaveCount(0);
});
