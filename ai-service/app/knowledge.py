import json,re,uuid,pickle,shutil
from pathlib import Path
import numpy as np
from app.config import KB,EMBEDDING_MODEL
_MODEL=None

def normalize(text): return re.sub(r'\s+',' ',text or '').strip()

def chunk_text(text,chunk_size=1000,overlap=150):
    text=normalize(text);chunks=[];start=0
    while start<len(text):
        end=min(len(text),start+chunk_size)
        if end<len(text):
            cut=text.rfind(' ',start,end)
            if cut>start+chunk_size//2:end=cut
        part=text[start:end].strip()
        if part:chunks.append(part)
        if end>=len(text):break
        start=max(end-overlap,start+1)
    return chunks

def embed_documents(texts):
    global _MODEL
    try:
        from sentence_transformers import SentenceTransformer
        if _MODEL is None:_MODEL=SentenceTransformer(EMBEDDING_MODEL)
        matrix=_MODEL.encode(texts,normalize_embeddings=True,convert_to_numpy=True).astype('float32')
        return matrix,{'type':'sentence-transformers','model':EMBEDDING_MODEL}
    except Exception as exc:
        from sklearn.feature_extraction.text import TfidfVectorizer
        vectorizer=TfidfVectorizer(max_features=4096,ngram_range=(1,2));matrix=vectorizer.fit_transform(texts).toarray().astype('float32');matrix/=np.linalg.norm(matrix,axis=1,keepdims=True)+1e-9
        return matrix,{'type':'tfidf','error':str(exc)}

def embed_query(text,meta,vectorizer=None):
    if meta['type']=='sentence-transformers':
        global _MODEL
        from sentence_transformers import SentenceTransformer
        if _MODEL is None:_MODEL=SentenceTransformer(meta.get('model',EMBEDDING_MODEL))
        return _MODEL.encode([text],normalize_embeddings=True,convert_to_numpy=True).astype('float32')
    return vectorizer.transform([text]).toarray().astype('float32')

def create_knowledge_base(text,title,source_type='lecture',source_id=None):
    chunks=chunk_text(text)
    if not chunks:raise ValueError('No usable text was found for the knowledge base.')
    matrix,meta=embed_documents(chunks)
    kid=str(uuid.uuid4());folder=KB/kid;folder.mkdir(parents=True,exist_ok=True)
    np.save(folder/'embeddings.npy',matrix)
    (folder/'chunks.json').write_text(json.dumps(chunks,ensure_ascii=False),encoding='utf-8')
    (folder/'meta.json').write_text(json.dumps({'knowledge_base_id':kid,'title':title,'source_type':source_type,'source_id':source_id,'embedding':meta},ensure_ascii=False),encoding='utf-8')
    with open(folder/'embedder.pkl','wb') as f:pickle.dump(meta,f)
    try:
        import faiss
        index=faiss.IndexFlatIP(matrix.shape[1]);index.add(matrix);faiss.write_index(index,str(folder/'index.faiss'))
    except Exception:pass
    return {'knowledge_base_id':kid,'chunk_count':len(chunks)}

def delete_knowledge_base(kid):
    try:
        safe_id = str(uuid.UUID(str(kid)))
    except (ValueError, TypeError, AttributeError):
        raise ValueError('Invalid knowledge base ID.')
    folder = (KB / safe_id).resolve()
    root = KB.resolve()
    if folder.parent != root:
        raise ValueError('Invalid knowledge base ID.')
    if not folder.exists():
        return False
    shutil.rmtree(folder)
    return True

def _load(kid):
    folder=KB/kid
    if not (folder/'chunks.json').exists():return None
    chunks=json.loads((folder/'chunks.json').read_text(encoding='utf-8'));matrix=np.load(folder/'embeddings.npy');meta=json.loads((folder/'meta.json').read_text(encoding='utf-8'))['embedding']
    vectorizer=None
    if meta['type']=='tfidf':
        # The fitted vectorizer is stored separately in this case.
        with open(folder/'embedder.pkl','rb') as f:
            obj=pickle.load(f)
        if isinstance(obj,dict):
            # Older/fallback KBs cannot transform a new query, so use lexical scoring below.
            vectorizer=None
        else:vectorizer=obj
    return folder,chunks,matrix,meta,vectorizer

def retrieve(knowledge_base_ids,query,top_k=6):
    hits=[]
    for kid in knowledge_base_ids:
        loaded=_load(kid)
        if not loaded:continue
        folder,chunks,matrix,meta,vectorizer=loaded
        if meta['type']=='sentence-transformers':
            q=embed_query(query,meta);scores=(q@matrix.T)[0]
        else:
            # Deterministic lexical fallback for development if transformer embeddings are unavailable.
            qwords=set(re.findall(r'\w+',query.lower()));scores=np.array([len(qwords & set(re.findall(r'\w+',c.lower())))/(len(qwords)+1e-6) for c in chunks],dtype='float32')
        for idx in np.argsort(scores)[::-1][:top_k]:hits.append({'knowledge_base_id':kid,'content':chunks[int(idx)],'score':float(scores[int(idx)])})
    hits.sort(key=lambda x:x['score'],reverse=True);return hits[:top_k]

def retrieve_text_chunks(text, query, source_name, top_k=4):
    """Rank chunks from a one-off upload without storing a knowledge base."""
    chunks = chunk_text(text)
    if not chunks:
        return []
    try:
        from sentence_transformers import SentenceTransformer
        global _MODEL
        if _MODEL is None:
            _MODEL = SentenceTransformer(EMBEDDING_MODEL)
        matrix = _MODEL.encode(chunks, normalize_embeddings=True, convert_to_numpy=True).astype('float32')
        query_vector = _MODEL.encode([query], normalize_embeddings=True, convert_to_numpy=True).astype('float32')[0]
        scores = matrix @ query_vector
    except Exception:
        query_words = set(re.findall(r'\w+', query.lower()))
        scores = np.array([
            len(query_words & set(re.findall(r'\w+', chunk.lower()))) / (len(query_words) + 1e-6)
            for chunk in chunks
        ], dtype='float32')
    indexes = np.argsort(scores)[::-1][:top_k]
    return [
        {'content': chunks[int(i)], 'score': float(scores[int(i)]), 'source_name': source_name}
        for i in indexes
    ]

def get_all_chunks(knowledge_base_ids,limit=80):
    out=[]
    for kid in knowledge_base_ids:
        loaded=_load(kid)
        if loaded:
            _,chunks,_,_,_=loaded
            out.extend({'knowledge_base_id':kid,'content':c} for c in chunks)
    return out[:limit]
