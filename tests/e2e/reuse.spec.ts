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
test('two demo contexts receive and persist messages',async({browser,baseURL})=>{
 test.skip(!process.env.RESCRAP_TEST_DEMO,'Requires a staging project with demo sign-up enabled.');
 const a=await browser.newContext({baseURL}), b=await browser.newContext({baseURL});
 const seller=await a.newPage(),buyer=await b.newPage();
 try{
  await seller.goto('/#/demo');
  await seller.getByRole('button',{name:'Start new workspace'}).click();
  await seller.getByRole('button',{name:/Priya/}).click();
  await seller.waitForURL(/marketplace/);
  await seller.goto('/#/demo');
  const code=(await seller.locator('.mono').textContent())!.trim();
  await buyer.goto('/#/demo?code='+code);
  await buyer.getByRole('button',{name:'Find workspace'}).click();
  await buyer.getByRole('button',{name:/Arjun/}).click();
  await buyer.waitForURL(/marketplace/);
  const items=buyer.locator('.listing-info h3 a');
  await expect(items.first()).toBeVisible();
  let picked=false;
  for(let i=0;i<await items.count();i++){
   await items.nth(i).click();
   await expect(buyer.locator('.product-copy')).toBeVisible();
   const sellerLabel=buyer.getByRole('link',{name:'Priya',exact:true});
   try{await sellerLabel.waitFor({timeout:1500});}catch{await buyer.goBack();await expect(items.first()).toBeVisible();continue;}
   await buyer.getByRole('button',{name:'Message seller'}).click();
   picked=true;break;
  }
  expect(picked).toBeTruthy();
  await buyer.getByRole('textbox',{name:'Message',exact:true}).fill('Hi');
  await buyer.getByRole('button',{name:'Send message'}).click();
  await expect(buyer.getByRole('log').getByText('Hi',{exact:true})).toBeVisible();
  await seller.goto('/#/messages');
  await seller.getByRole('link',{name:/Arjun/}).click();
  await expect(seller.getByRole('log').getByText('Hi',{exact:true})).toBeVisible();
  await buyer.getByRole('textbox',{name:'Message',exact:true}).fill('Can we arrange pickup?');
  await buyer.getByRole('button',{name:'Send message'}).click();
  await expect(seller.getByRole('log').getByText('Can we arrange pickup?',{exact:true})).toBeVisible();
  await seller.reload();
  await expect(seller.getByRole('log').getByText('Can we arrange pickup?',{exact:true})).toBeVisible();
 }finally{await Promise.all([a.close(),b.close()]);}
});
