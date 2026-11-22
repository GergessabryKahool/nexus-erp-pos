// Imported only by the isolated integration server; all Turbo traffic is synthetic.
const original=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 if(!String(input).startsWith('https://platform.turbo.info/external-api/'))return original(input,init);
 const body=JSON.parse(init?.body||'{}');
 if(body.search_key==='990001')return Response.json({success:true,result:[{code:'990001',status_code:3,status:'Fixture: carrier received',delay_reason:null,captain:'Fixture captain',captain_number1:'01011111111',captain_number2:'01022222222'}]});
 if(body.search_key==='990003')return Response.json({success:true,result:[{code:'990003',status_code:3,status:'Fixture: carrier received',captain:'Updated captain',captain_number1:'01033333333',captain_number2:''}]});
 if(body.search_key==='990002')return Response.json({success:true,result:[{code:'990002',status_code:5,status:'Fixture: returned',return_reason:'Fixture refusal'}]});
 return Response.json({success:false,message:'Fixture not found'},{status:404});
};
